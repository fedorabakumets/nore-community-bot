/* Lazy local PixiJS bundle. No Canvas2D renderer or external CDN. */
(function(w){"use strict";let loading=null;w.NoraDiceRender={async create(canvas,C,options){if(!loading)loading=import("/vendor/dice-pixi.bundle.js?v=classic-field-1").catch(e=>{loading=null;throw e});const m=await loading;return m.createRenderer(canvas,C,options)}}})(window);
