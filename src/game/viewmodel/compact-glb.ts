/** Extract a single GLB scene variant before Three.js decodes its materials/textures.
 * All processing happens locally in the browser; uploaded game assets are never stored.
 */
import type { LocalModelSlot } from "@/lib/local-models";
type Data = Record<string, any>;
const MAGIC=0x46546c67, JSON_TYPE=0x4e4f534a, BIN_TYPE=0x004e4942;
const pad=(n:number)=>(n+3)&~3;

function variant(file:string, slot:LocalModelSlot, roots:number[], nodes:Data[]):number {
  const name=file.toLowerCase();
  const token=slot==="arm"?"FP_":name.includes("kuronami")?"Ninja":name.includes("prelude")?"DemonStone":name.includes("rogue")?"Rogue":"";
  const matches=(n:string)=>slot==="arm"?n.startsWith("FP_"):n.startsWith("GN_AK_")&&!n.includes("Magazine")&&!n.includes("RedDot");
  const selected=roots.find(i=>matches(nodes[i]?.name??"")&&(!token||(nodes[i]?.name??"").includes(token)))
    ??roots.find(i=>matches(nodes[i]?.name??""));
  if(selected===undefined)throw new Error(`No compatible ${slot} model in this GLB.`);
  return selected;
}

export function compactGlb(source:ArrayBuffer, slot:LocalModelSlot, filename:string):ArrayBuffer {
  const h=new DataView(source);
  if(source.byteLength<28||h.getUint32(0,true)!==MAGIC||h.getUint32(4,true)!==2)throw new Error("Invalid glTF 2.0 GLB.");
  const jsonSize=h.getUint32(12,true);
  if(h.getUint32(16,true)!==JSON_TYPE||20+jsonSize+8>source.byteLength)throw new Error("Invalid GLB JSON.");
  const binHeader=20+jsonSize, binSize=h.getUint32(binHeader,true);
  if(h.getUint32(binHeader+4,true)!==BIN_TYPE||binHeader+8+binSize>source.byteLength)throw new Error("Missing GLB binary data.");
  const gltf:Data=JSON.parse(new TextDecoder().decode(new Uint8Array(source,20,jsonSize)));
  if(!Array.isArray(gltf.buffers)||gltf.buffers.length!==1)throw new Error("Only self-contained GLBs are supported.");
  const roots:number[]=gltf.scenes?.[gltf.scene??0]?.nodes??[];
  const chosen=variant(filename,slot,roots,gltf.nodes??[]);
  gltf.scenes=[{nodes:[chosen]}]; gltf.scene=0; gltf.animations=[];

  const views=new Set<number>(), nodes=new Set<number>(), meshes=new Set<number>(), skins=new Set<number>();
  const accessors=new Set<number>(), materials=new Set<number>(), textures=new Set<number>(), images=new Set<number>();
  function visitNode(id:number):void {
    if(nodes.has(id))return;
    const n=gltf.nodes?.[id]; if(!n)return;
    nodes.add(id);
    if(typeof n.mesh==="number")visitMesh(n.mesh);
    if(typeof n.skin==="number")visitSkin(n.skin);
    for(const child of n.children??[])visitNode(child);
  }
  function visitSkin(id:number):void {
    if(skins.has(id))return;
    const s=gltf.skins?.[id]; if(!s)return;
    skins.add(id);
    if(typeof s.inverseBindMatrices==="number")visitAccessor(s.inverseBindMatrices);
    if(typeof s.skeleton==="number")visitNode(s.skeleton);
    for(const joint of s.joints??[])visitNode(joint);
  }
  function visitAccessor(id:number):void {
    if(accessors.has(id))return;
    const a=gltf.accessors?.[id];if(!a)return;
    accessors.add(id);
    if(typeof a.bufferView==="number")views.add(a.bufferView);
    if(typeof a.sparse?.indices?.bufferView==="number")views.add(a.sparse.indices.bufferView);
    if(typeof a.sparse?.values?.bufferView==="number")views.add(a.sparse.values.bufferView);
  }
  function visitMaterial(id:number):void {
    if(materials.has(id))return;
    const m=gltf.materials?.[id];if(!m)return;
    materials.add(id);
    function walk(value:unknown):void {
      if(!value||typeof value!=="object")return;
      if(Array.isArray(value)){for(const x of value)walk(x);return;}
      for(const [key,v] of Object.entries(value)){
        if(key.toLowerCase().includes("texture")&&v&&typeof v==="object"&&typeof (v as Data).index==="number")visitTexture((v as Data).index);
        walk(v);
      }
    }
    walk(m);
  }
  function visitTexture(id:number):void {
    if(textures.has(id))return;
    const t=gltf.textures?.[id];if(!t)return;
    textures.add(id);
    if(typeof t.source==="number")visitImage(t.source);
    if(typeof t.extensions?.KHR_texture_basisu?.source==="number")visitImage(t.extensions.KHR_texture_basisu.source);
  }
  function visitImage(id:number):void {
    if(images.has(id))return;
    const im=gltf.images?.[id];if(!im)return;
    images.add(id);
    if(typeof im.bufferView==="number")views.add(im.bufferView);
  }
  function visitMesh(id:number):void {
    if(meshes.has(id))return;
    const m=gltf.meshes?.[id];if(!m)return;
    meshes.add(id);
    for(const p of m.primitives??[]){
      if(typeof p.indices==="number")visitAccessor(p.indices);
      if(typeof p.material==="number")visitMaterial(p.material);
      for(const a of Object.values(p.attributes??{}))if(typeof a==="number")visitAccessor(a);
      for(const target of p.targets??[])for(const a of Object.values(target))if(typeof a==="number")visitAccessor(a);
      if(typeof p.extensions?.KHR_draco_mesh_compression?.bufferView==="number")views.add(p.extensions.KHR_draco_mesh_compression.bufferView);
    }
  }
  visitNode(chosen);

  // Reindex every reachable JSON resource so no unused mesh references remain.
  function prune(key:string,selected:Set<number>):Map<number,number> {
    const before:Data[]=gltf[key]??[];
    const ids=[...selected].sort((a,b)=>a-b);
    const index=new Map(ids.map((id,newId)=>[id,newId]));
    gltf[key]=ids.map(id=>{
      if(!before[id])throw new Error(`Missing GLB ${key}[${id}]`);
      return before[id];
    });
    return index;
  }
  const nodeIds=prune("nodes",nodes),meshIds=prune("meshes",meshes),skinIds=prune("skins",skins);
  const accessorIds=prune("accessors",accessors),materialIds=prune("materials",materials);
  const textureIds=prune("textures",textures),imageIds=prune("images",images),viewIds=prune("bufferViews",views);
  const ref=(mapping:Map<number,number>,old:number):number=>{
    const value=mapping.get(old);
    if(value===undefined)throw new Error(`Missing GLB linked resource ${old}`);
    return value;
  };
  gltf.scenes=[{nodes:[ref(nodeIds,chosen)]}];
  for(const n of gltf.nodes) {
    if(n.children)n.children=n.children.map((id:number)=>ref(nodeIds,id));
    if(typeof n.mesh==="number")n.mesh=ref(meshIds,n.mesh);
    if(typeof n.skin==="number")n.skin=ref(skinIds,n.skin);
  }
  for(const skin of gltf.skins) {
    skin.joints=(skin.joints??[]).map((id:number)=>ref(nodeIds,id));
    if(typeof skin.skeleton==="number")skin.skeleton=ref(nodeIds,skin.skeleton);
    if(typeof skin.inverseBindMatrices==="number")skin.inverseBindMatrices=ref(accessorIds,skin.inverseBindMatrices);
  }
  for(const m of gltf.meshes)for(const p of m.primitives??[]){
    if(typeof p.indices==="number")p.indices=ref(accessorIds,p.indices);
    if(typeof p.material==="number")p.material=ref(materialIds,p.material);
    for(const [key,id] of Object.entries(p.attributes??{}))if(typeof id==="number")p.attributes[key]=ref(accessorIds,id);
    for(const morph of p.targets??[])for(const [key,id] of Object.entries(morph))if(typeof id==="number")morph[key]=ref(accessorIds,id);
    const draco=p.extensions?.KHR_draco_mesh_compression;
    if(typeof draco?.bufferView==="number")draco.bufferView=ref(viewIds,draco.bufferView);
  }
  for(const a of gltf.accessors){
    if(typeof a.bufferView==="number")a.bufferView=ref(viewIds,a.bufferView);
    if(typeof a.sparse?.indices?.bufferView==="number")a.sparse.indices.bufferView=ref(viewIds,a.sparse.indices.bufferView);
    if(typeof a.sparse?.values?.bufferView==="number")a.sparse.values.bufferView=ref(viewIds,a.sparse.values.bufferView);
  }
  function patchTextures(value:unknown):void {
    if(!value||typeof value!=="object")return;
    if(Array.isArray(value)){for(const v of value)patchTextures(v);return;}
    for(const [key,v] of Object.entries(value)){
      if(key.toLowerCase().includes("texture")&&v&&typeof v==="object"&&typeof (v as Data).index==="number")
        (v as Data).index=ref(textureIds,(v as Data).index);
      patchTextures(v);
    }
  }
  for(const m of gltf.materials)patchTextures(m);
  for(const t of gltf.textures){
    if(typeof t.source==="number")t.source=ref(imageIds,t.source);
    if(typeof t.extensions?.KHR_texture_basisu?.source==="number")
      t.extensions.KHR_texture_basisu.source=ref(imageIds,t.extensions.KHR_texture_basisu.source);
  }
  for(const im of gltf.images)if(typeof im.bufferView==="number")im.bufferView=ref(viewIds,im.bufferView);

  const allViews:Data[]=gltf.bufferViews;
  let next=0;
  const segments:{from:number,size:number,to:number}[]=[];
  for(const oldId of [...views].sort((a,b)=>a-b)){
    const v=allViews[ref(viewIds,oldId)],from=v?.byteOffset??0;
    if(!v||v.buffer!==0||!Number.isSafeInteger(v.byteLength)||v.byteLength<0||from+v.byteLength>binSize)
      throw new Error("Invalid GLB buffer view.");
    next=pad(next);segments.push({from,size:v.byteLength,to:next});v.byteOffset=next;next+=v.byteLength;
  }
  gltf.buffers[0].byteLength=pad(next);
  const json=new TextEncoder().encode(JSON.stringify(gltf));
  const jsonPadded=pad(json.length),binPadded=pad(next);
  const output=new ArrayBuffer(12+8+jsonPadded+8+binPadded);
  const header=new DataView(output),out=new Uint8Array(output);
  header.setUint32(0,MAGIC,true);header.setUint32(4,2,true);header.setUint32(8,output.byteLength,true);
  header.setUint32(12,jsonPadded,true);header.setUint32(16,JSON_TYPE,true);
  out.fill(0x20,20,20+jsonPadded);out.set(json,20);
  const binOut=20+jsonPadded;
  header.setUint32(binOut,binPadded,true);header.setUint32(binOut+4,BIN_TYPE,true);
  const src=new Uint8Array(source),srcStart=binHeader+8;
  for(const s of segments)out.set(src.subarray(srcStart+s.from,srcStart+s.from+s.size),binOut+8+s.to);
  return output;
}
