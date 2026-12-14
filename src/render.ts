import fragment from "./map.frag?raw";
export type View = { x: number; y: number; side: number };
export type Reference = {
  data: Uint8Array | ImageBitmap;
  opacity: number;
  angle: number;
  zoom: number;
  x: number;
  y: number;
  visible: boolean;
};
export function renderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    preserveDrawingBuffer: true,
  });
  if (!gl) throw Error("无法启动 WebGL2，请检查图形加速设置");
  const program = gl.createProgram()!;
  for (const [type, source] of [
    [
      gl.VERTEX_SHADER,
      `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`,
    ],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
      throw Error(gl.getShaderInfoLog(s)!);
    gl.attachShader(program, s);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(program)!);
  gl.useProgram(program);
  const loc = (s: string) => gl.getUniformLocation(program, s);
  const textures = [gl.createTexture(), gl.createTexture()];
  const cached: unknown[] = [];
  const blank = new Uint8Array(512 * 512).fill(35);
  function draw(map: Uint8Array, v: View, r?: Reference, output = false) {
    const ratio = output ? 1 : window.devicePixelRatio;
    const w = output ? 1024 : Math.round(canvas.clientWidth * ratio),
      height = output ? 1024 : Math.round(canvas.clientHeight * ratio);
    if (canvas.width !== w || canvas.height !== height) {
      canvas.width = w;
      canvas.height = height;
    }
    gl!.viewport(0, 0, w, height);
    const ghost = r?.data ?? blank;
    [map, ghost].forEach((data, i) => {
      if (cached[i] === data) return;
      cached[i] = data;
      gl!.activeTexture(gl!.TEXTURE0 + i);
      gl!.bindTexture(gl!.TEXTURE_2D, textures[i]);
      for (const key of [gl!.TEXTURE_WRAP_S, gl!.TEXTURE_WRAP_T])
        gl!.texParameteri(gl!.TEXTURE_2D, key, gl!.CLAMP_TO_EDGE);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
      if (data instanceof Uint8Array)
        gl!.texImage2D(
          gl!.TEXTURE_2D,
          0,
          gl!.R8,
          512,
          512,
          0,
          gl!.RED,
          gl!.UNSIGNED_BYTE,
          data,
        );
      else
        gl!.texImage2D(
          gl!.TEXTURE_2D,
          0,
          gl!.RGBA,
          gl!.RGBA,
          gl!.UNSIGNED_BYTE,
          data,
        );
    });
    const aspect =
      ghost instanceof ImageBitmap ? ghost.width / ghost.height : 1;
    gl!.uniform1i(loc("ghost"), 1);
    gl!.uniform1i(loc("field"), 0);
    gl!.uniform2f(loc("screen"), w, height);
    gl!.uniform2f(loc("origin"), v.x * ratio, v.y * ratio);
    gl!.uniform1f(loc("side"), v.side * ratio);
    gl!.uniform1i(loc("photo"), +(ghost instanceof ImageBitmap));
    gl!.uniform1i(loc("emptyMap"), +!map.some((z) => z > 98));
    gl!.uniform1i(loc("outputOnly"), +output);
    gl!.uniform1f(loc("opacity"), r?.visible ? r.opacity : 0);
    gl!.uniform2f(loc("aspect"), Math.min(1, aspect), Math.min(1, 1 / aspect));
    gl!.uniform2f(loc("shift"), r?.x ?? 0, r?.y ?? 0);
    gl!.uniform1f(loc("zoom"), r?.zoom ?? 1);
    gl!.uniform1f(loc("angle"), ((r?.angle ?? 0) * Math.PI) / 180);
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
  }
  return draw;
}
