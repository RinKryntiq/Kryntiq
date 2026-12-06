import { useEffect, useRef, useState } from "react";
import type { Viewmodel } from "@/game/viewmodel/viewmodel";
import { weaponShape, type Hand } from "@/game/viewmodel/skins";
import type { TapWeapon } from "@/game/combat";

/** Live 3D preview of the chosen skin. Loads three.js on demand; shows a note without WebGL. */
export function ViewmodelPreview({
  skin,
  weapon,
  hand,
}: {
  skin: string;
  weapon: TapWeapon;
  hand: Hand;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const vm = useRef<Viewmodel | null>(null);
  const [unsupported, setUnsupported] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void import("@/game/viewmodel/viewmodel").then(({ Viewmodel }) => {
      if (cancelled || !canvas.current) return;
      const created = Viewmodel.create(canvas.current, {
        skin,
        weapon: weaponShape(weapon),
        hand,
        preview: true,
      });
      if (!created) {
        setUnsupported(true);
        return;
      }
      vm.current = created;
    });
    return () => {
      cancelled = true;
      vm.current?.destroy();
      vm.current = null;
    };
    // created once; skin/weapon changes are applied below without rebuilding the renderer
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    vm.current?.setSkin(skin);
  }, [skin]);
  useEffect(() => {
    vm.current?.setWeapon(weaponShape(weapon));
  }, [weapon]);
  useEffect(() => {
    vm.current?.setHand(hand);
  }, [hand]);

  return (
    <div className="relative overflow-hidden rounded-md border border-border bg-surface">
      <canvas
        ref={canvas}
        aria-label="Weapon skin preview"
        role="img"
        className="block h-56 w-full"
      />
      {unsupported && (
        <p className="absolute inset-0 grid place-items-center p-4 text-center text-xs text-muted-foreground">
          3D preview needs WebGL, which isn&apos;t available in this browser. The game still works
          without the weapon model.
        </p>
      )}
    </div>
  );
}
