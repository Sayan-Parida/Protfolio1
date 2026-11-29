export const vertexScreen = `#version 300 es
in vec2 aPosition;
out vec2 vUV;
void main() {
  vUV = aPosition * .5 + .5;
  gl_Position = vec4(aPosition, 0., 1.);
}`;

export function program(gl, vertex, fragment) {
  function shader(type, source) {
    const result = gl.createShader(type);
    gl.shaderSource(result, source);
    gl.compileShader(result);
    if (!gl.getShaderParameter(result, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(result));
    return result;
  }
  const result = gl.createProgram();
  const stages = [shader(gl.VERTEX_SHADER, vertex), shader(gl.FRAGMENT_SHADER, fragment)];
  for (const stage of stages) gl.attachShader(result, stage);
  gl.linkProgram(result);
  for (const stage of stages) gl.deleteShader(stage);
  if (!gl.getProgramParameter(result, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(result));
  return result;
}

export function screen(gl, fragment) {
  const p = program(gl, vertexScreen, fragment);
  const vao = gl.createVertexArray();
  const buffer = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
  const address = gl.getAttribLocation(p, 'aPosition');
  gl.enableVertexAttribArray(address);
  gl.vertexAttribPointer(address, 2, gl.FLOAT, false, 0, 0);
  return {
    draw(values) {
      gl.useProgram(p);
      uniforms(gl, p, values);
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  };
}

const uniformCache = new WeakMap();
export function uniforms(gl, p, values) {
  let addresses = uniformCache.get(p);
  if (!addresses) {
    addresses = new Map();
    uniformCache.set(p, addresses);
  }
  for (const [name, value] of Object.entries(values)) {
    if (!addresses.has(name)) addresses.set(name, gl.getUniformLocation(p, name));
    const address = addresses.get(name);
    if (address === null) continue;
    if (typeof value === 'number') gl.uniform1f(address, value);
    else if (value.length === 2) gl.uniform2fv(address, value);
    else if (value.length === 3) gl.uniform3fv(address, value);
  }
}

export const spring = (value = 0) => ({
  value,
  target: value,
  speed: 0,
  step(dt, stiffness = 92, damping = 14) {
    this.speed += ((this.target - this.value) * stiffness - this.speed * damping) * dt;
    this.value += this.speed * dt;
    return this.value;
  }
});
export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
export const noise = `float squared(float x) { return x*x; }
float grain(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))) - .5;
}`;
