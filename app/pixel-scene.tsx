"use client";

import { useEffect, useRef } from "react";

export function PixelScene({ scene }: { scene: "hills" | "study" }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    function rect(x: number, y: number, w: number, h: number, colour: string) {
      if (!ctx) return;
      ctx.fillStyle = colour;
      ctx.fillRect(x, y, w, h);
    }
    if (scene === "hills") {
      for (let y = 0; y < 100; y++) rect(0,y,144,1,`rgb(${41+y/2},${50+y/2},${75+y/3})`);
      rect(84,12,9,11,"#dfceb0");
      rect(82,14,13,7,"#dfceb0");
      ["#697785","#4b6471","#34545d"].forEach((colour, layer) => {
        for (let x = 0; x < 144; x++) {
          const y = Math.round(48+layer*13+12*Math.sin(x/31+layer*2)+3*Math.sin(x/13));
          rect(x,y,1,100-y,colour);
        }
      });
      for (let x = 0; x < 144; x += 4) {
        const base = 92+Math.round(5*Math.sin(x/21));
        const height = 7+x%9;
        for (let i=0; i<height; i++) rect(x-Math.floor(i/4),base-height+i,1+2*Math.floor(i/4),1,"#203d40");
      }
      rect(95,66,7,5,"#534742"); rect(94,65,9,2,"#302f38"); rect(98,68,2,2,"#ffdb87");
      return;
    }
    rect(0,0,144,100,"#68493a");
    for (let x=0;x<144;x+=9) rect(x,0,1,86,"#503930");
    for (const x of [5,97]) {
      rect(x,11,40,66,"#302628");
      for (const y of [26,42,58,74]) {
        for (let b=2;b<38;b+=4) {
          const height=6+(b+y)%8;
          rect(x+b,y-height,3,height,["#af7651","#8e794f","#667475","#975952"][(b/2+y/2)%4]);
        }
        rect(x,y,40,2,"#bb875a");
      }
    }
    rect(51,14,40,39,"#be9366");rect(54,17,34,33,"#506976");rect(70,17,2,33,"#73513d");
    rect(0,83,144,17,"#594033");rect(35,69,77,5,"#c59565");
    for (const x of [39,105]) rect(x,74,4,17,"#352622");
    rect(59,66,19,3,"#e6d3a2");rect(87,54,2,15,"#be8749");
    rect(83,50,10,4,"#ffcf78");rect(80,54,16,3,"#ffda8a");
  }, [scene]);
  return <canvas ref={ref} width={144} height={100} aria-hidden="true" />;
}
