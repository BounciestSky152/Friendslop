// Phones and tablets: fingers instead of a mouse and keyboard.
export const isTouch = !!globalThis.matchMedia?.('(pointer: coarse)').matches;

// Is there a real graphics card behind the screen, fit for "ultra"? Software
// renderers and phones are not.
export function strongGraphics() {
  if (isTouch) return false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl?.getExtension('EXT_color_buffer_float')) return false;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return !/swiftshader|llvmpipe|software|basic render/i.test(name);
  } catch {
    return false;
  }
}
