import {it,expect,vi} from 'vitest';
import {OrbitSnapRenderer} from '../src/game/renderer';
it.each(['endless','daily'])('reuses %s clouds and repaints only the layer whose palette changes',(mode)=>{
  const gradient={addColorStop:vi.fn()};
  const paint={createRadialGradient:vi.fn(()=>gradient),clearRect:vi.fn(),fillRect:vi.fn()};
  const createElement=vi.fn(()=>({getContext:()=>paint}));
  vi.stubGlobal('document',{createElement});
  try {
    const renderer=Object.assign(Object.create(OrbitSnapRenderer.prototype),{clouds:[]});
    const ctx={drawImage:vi.fn()};
    const engine={mode,cameraY:0,palette:{primary:'#ff22aa',secondary:'#44ddff'}};
    for(let i=0;i<600;i++){
      engine.cameraY-=1;
      renderer.drawNebula(ctx,engine,800,1280);
    }
    expect(paint.createRadialGradient).toHaveBeenCalledTimes(2);
    expect(ctx.drawImage).toHaveBeenCalledTimes(1200);
    engine.palette.primary='#2288ff';
    renderer.drawNebula(ctx,engine,800,1280);
    expect(paint.createRadialGradient).toHaveBeenCalledTimes(3);
    expect(createElement).toHaveBeenCalledTimes(2);
  } finally {vi.unstubAllGlobals()}
});
