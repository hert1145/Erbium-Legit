  const BLADE_OUTLINE_DEFAULT_COLOR = '#FFFFFF';
  const BLADE_OUTLINE_STRENGTH = 0.85;
  const BLADE_OUTLINE_GLOW_STRENGTH = 0.9;
  const BLADE_OUTLINE_VERTEX_SOURCE = '#version 300 es\nout vec2 v_uv;\nvoid main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); v_uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }';
  const bladeOutlineStates = typeof WeakMap === 'function' ? new WeakMap() : null;
  let bladeOutlineColorKey = '';
  let bladeOutlineColorValue = [1, 1, 1];
  let bladeOutlineCapture = null;
  let bladeOutlineReplaying = false;

  function bladeOutlineColor() {
    const raw = String(cfg.bladeSlashColor || '');
    if (raw === bladeOutlineColorKey) return bladeOutlineColorValue;
    const match = /^#([0-9a-f]{6})$/i.exec(raw);
    const value = match ? parseInt(match[1], 16) : parseInt(BLADE_OUTLINE_DEFAULT_COLOR.slice(1), 16);
    bladeOutlineColorKey = raw;
    bladeOutlineColorValue = [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
    return bladeOutlineColorValue;
  }

  function bladeOutlineGlowSize() {
    const value = Number(cfg.bladeSlashGlowSize);
    if (!Number.isFinite(value)) return 8;
    return Math.round(Math.max(1, Math.min(24, value)));
  }

  function bladeOutlineGlowRadius(height) {
    const scale = Math.max(0.5, height / 720);
    return bladeOutlineGlowSize() * scale;
  }

  function bladeOutlineCtor(name) {
    try { if (name === 'Renderer' && typeof Renderer !== 'undefined') return Renderer; } catch (error) { }
    try { if (name === 'Game' && typeof Game !== 'undefined') return Game; } catch (error) { }
    try { return window[name] || null; } catch (error) { return null; }
  }

  function bladeOutlineCopyMatrix(value) {
    if (!value || typeof value.length !== 'number' || value.length < 16) return value;
    return new Float32Array(value);
  }

  function bladeOutlineRecord(kind, renderer, original, args) {
    const capture = bladeOutlineCapture;
    if (!capture || bladeOutlineReplaying || capture.renderer !== renderer) return;
    const list = Array.prototype.slice.call(args);
    if (kind === 'mesh') list[1] = bladeOutlineCopyMatrix(list[1]);
    else list[2] = bladeOutlineCopyMatrix(list[2]);
    capture.calls.push({
      kind,
      renderer,
      draw: original,
      args: list,
      vp: bladeOutlineCopyMatrix(renderer.vp),
      camPos: Array.isArray(renderer.camPos) ? renderer.camPos.slice(0, 3) : [0, 0, 0],
    });
  }

  function bladeOutlineShader(gl, type, source) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter && !gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      if (gl.deleteShader) gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  function bladeOutlineProgram(state, gl) {
    if (state.program) return state.program;
    if (!gl || typeof gl.createShader !== 'function' || typeof gl.createProgram !== 'function') return null;
    const fragmentSource = '#version 300 es\nprecision highp float;\nuniform sampler2D u_mask;\nuniform sampler2D u_glowTex;\nuniform vec2 u_texel;\nuniform float u_radius;\nuniform vec3 u_color;\nuniform float u_opacity;\nuniform float u_glow;\nuniform float u_glowOpacity;\nin vec2 v_uv;\nout vec4 o;\nfloat maskAt(vec2 uv){ if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0; return texture(u_mask, uv).a; }\nvoid main(){\n  vec2 uv = gl_FragCoord.xy * u_texel;\n  float center = maskAt(uv);\n  float cover = 0.0;\n  for (int i = 0; i < 16; i++) {\n    float a = float(i) * 0.3926990817;\n    vec2 d = vec2(cos(a), sin(a)) * u_radius * u_texel;\n    cover = max(cover, maskAt(uv + d));\n    cover = max(cover, maskAt(uv + d * 0.5));\n  }\n  float alpha = clamp((cover - center) * 1.5, 0.0, 1.0) * u_opacity;\n  if (u_glow > 0.5) {\n    float halo = clamp((texture(u_glowTex, uv).a - center) * 2.0, 0.0, 1.0);\n    alpha = clamp(alpha + halo * u_glowOpacity, 0.0, 1.0);\n  }\n  if (alpha <= 0.001) discard;\n  o = vec4(u_color, alpha);\n}';
    const vertex = bladeOutlineShader(gl, gl.VERTEX_SHADER, BLADE_OUTLINE_VERTEX_SOURCE);
    const fragment = bladeOutlineShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
    if (!vertex || !fragment) return null;
    const program = gl.createProgram();
    if (!program) return null;
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (gl.getProgramParameter && !gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    const uniforms = {
      mask: gl.getUniformLocation(program, 'u_mask'),
      glowTex: gl.getUniformLocation(program, 'u_glowTex'),
      texel: gl.getUniformLocation(program, 'u_texel'),
      radius: gl.getUniformLocation(program, 'u_radius'),
      color: gl.getUniformLocation(program, 'u_color'),
      opacity: gl.getUniformLocation(program, 'u_opacity'),
      glow: gl.getUniformLocation(program, 'u_glow'),
      glowOpacity: gl.getUniformLocation(program, 'u_glowOpacity'),
    };
    state.program = { program, uniforms };
    return state.program;
  }

  function bladeOutlineBlurProgram(state, gl) {
    if (state.blurProgram) return state.blurProgram;
    if (!gl || typeof gl.createShader !== 'function' || typeof gl.createProgram !== 'function') return null;
    const fragmentSource = '#version 300 es\nprecision highp float;\nuniform sampler2D u_tex;\nuniform vec2 u_uvScale;\nuniform vec2 u_step;\nout vec4 o;\nvoid main(){\n  vec2 uv = gl_FragCoord.xy * u_uvScale;\n  float sum = 0.0;\n  float total = 0.0;\n  for (int i = -10; i <= 10; i++) {\n    float fi = float(i);\n    float w = exp(-2.0 * (fi / 6.0) * (fi / 6.0));\n    sum += texture(u_tex, uv + u_step * fi).a * w;\n    total += w;\n  }\n  o = vec4(0.0, 0.0, 0.0, sum / total);\n}';
    const vertex = bladeOutlineShader(gl, gl.VERTEX_SHADER, BLADE_OUTLINE_VERTEX_SOURCE);
    const fragment = bladeOutlineShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
    if (!vertex || !fragment) return null;
    const program = gl.createProgram();
    if (!program) return null;
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (gl.getProgramParameter && !gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    const uniforms = {
      tex: gl.getUniformLocation(program, 'u_tex'),
      uvScale: gl.getUniformLocation(program, 'u_uvScale'),
      step: gl.getUniformLocation(program, 'u_step'),
    };
    state.blurProgram = { program, uniforms };
    return state.blurProgram;
  }

  function bladeOutlineState(gl) {
    if (!bladeOutlineStates) return null;
    let state = bladeOutlineStates.get(gl);
    if (!state) {
      state = {
        width: 0, height: 0, fbo: null, tex: null, program: null, vao: null,
        glowWidth: 0, glowHeight: 0, glowFboA: null, glowTexA: null, glowFboB: null, glowTexB: null,
        blurProgram: null,
      };
      bladeOutlineStates.set(gl, state);
    }
    return state;
  }

  function bladeOutlineEnsureTarget(state, gl, width, height) {
    if (state.width === width && state.height === height && state.fbo && state.tex) return true;
    if (state.fbo && gl.deleteFramebuffer) { try { gl.deleteFramebuffer(state.fbo); } catch (error) { } }
    if (state.tex && gl.deleteTexture) { try { gl.deleteTexture(state.tex); } catch (error) { } }
    state.fbo = null; state.tex = null; state.width = 0; state.height = 0;
    if (typeof gl.createTexture !== 'function' || typeof gl.createFramebuffer !== 'function') return false;
    const tex = gl.createTexture();
    const fbo = gl.createFramebuffer();
    if (!tex || !fbo) return false;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8 || gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    let complete = true;
    try {
      if (typeof gl.checkFramebufferStatus === 'function' && gl.FRAMEBUFFER_COMPLETE !== undefined) {
        complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      }
    } catch (error) { complete = false; }
    if (!complete) {
      if (gl.deleteFramebuffer) { try { gl.deleteFramebuffer(fbo); } catch (error) { } }
      if (gl.deleteTexture) { try { gl.deleteTexture(tex); } catch (error) { } }
      return false;
    }
    state.fbo = fbo;
    state.tex = tex;
    state.width = width;
    state.height = height;
    return true;
  }

  function bladeOutlineEnsureGlowTarget(state, gl, width, height) {
    const glowWidth = Math.max(1, Math.ceil(width / 2));
    const glowHeight = Math.max(1, Math.ceil(height / 2));
    if (state.glowWidth === glowWidth && state.glowHeight === glowHeight && state.glowFboA && state.glowTexA && state.glowFboB && state.glowTexB) return true;
    for (const fbo of [state.glowFboA, state.glowFboB]) if (fbo && gl.deleteFramebuffer) { try { gl.deleteFramebuffer(fbo); } catch (error) { } }
    for (const tex of [state.glowTexA, state.glowTexB]) if (tex && gl.deleteTexture) { try { gl.deleteTexture(tex); } catch (error) { } }
    state.glowWidth = 0; state.glowHeight = 0;
    state.glowFboA = null; state.glowTexA = null; state.glowFboB = null; state.glowTexB = null;
    if (typeof gl.createTexture !== 'function' || typeof gl.createFramebuffer !== 'function') return false;
    const createPair = () => {
      const tex = gl.createTexture();
      const fbo = gl.createFramebuffer();
      if (!tex || !fbo) return null;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8 || gl.RGBA, glowWidth, glowHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      let complete = true;
      try {
        if (typeof gl.checkFramebufferStatus === 'function' && gl.FRAMEBUFFER_COMPLETE !== undefined) {
          complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
        }
      } catch (error) { complete = false; }
      if (!complete) {
        if (gl.deleteFramebuffer) { try { gl.deleteFramebuffer(fbo); } catch (error) { } }
        if (gl.deleteTexture) { try { gl.deleteTexture(tex); } catch (error) { } }
        return null;
      }
      return { fbo, tex };
    };
    const first = createPair();
    const second = first ? createPair() : null;
    if (!first || !second) {
      if (first) {
        if (gl.deleteFramebuffer) { try { gl.deleteFramebuffer(first.fbo); } catch (error) { } }
        if (gl.deleteTexture) { try { gl.deleteTexture(first.tex); } catch (error) { } }
      }
      return false;
    }
    state.glowFboA = first.fbo; state.glowTexA = first.tex;
    state.glowFboB = second.fbo; state.glowTexB = second.tex;
    state.glowWidth = glowWidth; state.glowHeight = glowHeight;
    return true;
  }

  function bladeOutlineVao(state, gl) {
    if (state.vao) return state.vao;
    if (typeof gl.createVertexArray === 'function') {
      try { state.vao = gl.createVertexArray(); } catch (error) { state.vao = null; }
    }
    return state.vao;
  }

  function bladeOutlineSaveState(gl) {
    const state = {
      framebuffer: null,
      viewport: null,
      scissor: false,
      blend: false,
      depthTest: false,
      depthMask: true,
      cullFace: false,
      colorMask: [true, true, true, true],
      clearColor: [0, 0, 0, 0],
      blendSrcRgb: null,
      blendDstRgb: null,
      blendSrcAlpha: null,
      blendDstAlpha: null,
      activeTexture: null,
      tex2d0: null,
      texArray0: null,
      tex2d1: null,
      program: null,
      vao: null,
    };
    try { state.framebuffer = gl.getParameter(gl.FRAMEBUFFER_BINDING); } catch (error) { }
    if (gl.DRAW_FRAMEBUFFER_BINDING !== undefined) { try { state.drawFramebuffer = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING); } catch (error) { } }
    if (gl.READ_FRAMEBUFFER_BINDING !== undefined) { try { state.readFramebuffer = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING); } catch (error) { } }
    try { state.viewport = gl.getParameter(gl.VIEWPORT); } catch (error) { }
    try { state.scissor = gl.isEnabled(gl.SCISSOR_TEST); } catch (error) { }
    try { state.blend = gl.isEnabled(gl.BLEND); } catch (error) { }
    try { state.depthTest = gl.isEnabled(gl.DEPTH_TEST); } catch (error) { }
    try { state.depthMask = gl.getParameter(gl.DEPTH_WRITEMASK); } catch (error) { }
    try { state.cullFace = gl.isEnabled(gl.CULL_FACE); } catch (error) { }
    try { state.colorMask = gl.getParameter(gl.COLOR_WRITEMASK) || state.colorMask; } catch (error) { }
    try { state.clearColor = gl.getParameter(gl.COLOR_CLEAR_VALUE) || state.clearColor; } catch (error) { }
    try { state.blendSrcRgb = gl.getParameter(gl.BLEND_SRC_RGB); } catch (error) { }
    try { state.blendDstRgb = gl.getParameter(gl.BLEND_DST_RGB); } catch (error) { }
    try { state.blendSrcAlpha = gl.getParameter(gl.BLEND_SRC_ALPHA); } catch (error) { }
    try { state.blendDstAlpha = gl.getParameter(gl.BLEND_DST_ALPHA); } catch (error) { }
    try { state.activeTexture = gl.getParameter(gl.ACTIVE_TEXTURE); } catch (error) { }
    try { state.program = gl.getParameter(gl.CURRENT_PROGRAM); } catch (error) { }
    try { state.vao = gl.getParameter(gl.VERTEX_ARRAY_BINDING); } catch (error) { }
    try {
      gl.activeTexture(gl.TEXTURE0);
      state.tex2d0 = gl.getParameter(gl.TEXTURE_BINDING_2D);
      if (gl.TEXTURE_BINDING_2D_ARRAY !== undefined) state.texArray0 = gl.getParameter(gl.TEXTURE_BINDING_2D_ARRAY);
      if (gl.TEXTURE1 !== undefined) {
        gl.activeTexture(gl.TEXTURE1);
        state.tex2d1 = gl.getParameter(gl.TEXTURE_BINDING_2D);
      }
      if (state.activeTexture) gl.activeTexture(state.activeTexture);
    } catch (error) { }
    return state;
  }

  function bladeOutlineRestoreState(gl, state) {
    if (!state) return;
    try {
      if (Array.isArray(state.viewport)) gl.viewport(state.viewport[0], state.viewport[1], state.viewport[2], state.viewport[3]);
      if (state.scissor) gl.enable(gl.SCISSOR_TEST); else gl.disable(gl.SCISSOR_TEST);
      if (state.cullFace) gl.enable(gl.CULL_FACE); else gl.disable(gl.CULL_FACE);
      if (state.blend) gl.enable(gl.BLEND); else gl.disable(gl.BLEND);
      if (state.blendSrcRgb !== null && state.blendDstRgb !== null) {
        if (typeof gl.blendFuncSeparate === 'function' && state.blendSrcAlpha !== null && state.blendDstAlpha !== null) {
          gl.blendFuncSeparate(state.blendSrcRgb, state.blendDstRgb, state.blendSrcAlpha, state.blendDstAlpha);
        } else if (typeof gl.blendFunc === 'function') {
          gl.blendFunc(state.blendSrcRgb, state.blendDstRgb);
        }
      }
      if (state.depthTest) gl.enable(gl.DEPTH_TEST); else gl.disable(gl.DEPTH_TEST);
      gl.depthMask(!!state.depthMask);
      if (Array.isArray(state.colorMask) && typeof gl.colorMask === 'function') {
        gl.colorMask(!!state.colorMask[0], !!state.colorMask[1], !!state.colorMask[2], !!state.colorMask[3]);
      }
      if (Array.isArray(state.clearColor)) gl.clearColor(state.clearColor[0], state.clearColor[1], state.clearColor[2], state.clearColor[3]);
      if (state.drawFramebuffer !== undefined && gl.DRAW_FRAMEBUFFER !== undefined) gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, state.drawFramebuffer || null);
      if (state.readFramebuffer !== undefined && gl.READ_FRAMEBUFFER !== undefined) gl.bindFramebuffer(gl.READ_FRAMEBUFFER, state.readFramebuffer || null);
      if (state.drawFramebuffer === undefined || state.readFramebuffer === undefined) gl.bindFramebuffer(gl.FRAMEBUFFER, state.framebuffer || null);
      gl.activeTexture(gl.TEXTURE0);
      if (state.tex2d0 !== undefined) gl.bindTexture(gl.TEXTURE_2D, state.tex2d0);
      if (state.texArray0 !== undefined && gl.TEXTURE_2D_ARRAY !== undefined) gl.bindTexture(gl.TEXTURE_2D_ARRAY, state.texArray0);
      if (state.tex2d1 !== undefined && gl.TEXTURE1 !== undefined) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, state.tex2d1);
      }
      if (state.activeTexture) gl.activeTexture(state.activeTexture);
      if (typeof gl.bindVertexArray === 'function') gl.bindVertexArray(state.vao || null);
      gl.useProgram(state.program || null);
    } catch (error) { }
  }

  function bladeOutlineRadius(height) {
    return Math.max(2, Math.min(8, Math.round(height * 0.004)));
  }

  function bladeOutlineRender(capture) {
    if (!capture || !Array.isArray(capture.calls) || !capture.calls.length) return false;
    const renderer = capture.renderer;
    const gl = renderer && renderer.gl;
    if (!gl) return false;
    const canvas = renderer.canvas || {};
    const width = Math.floor(Number(canvas.width || gl.drawingBufferWidth || 0));
    const height = Math.floor(Number(canvas.height || gl.drawingBufferHeight || 0));
    if (!(width > 0 && height > 0)) return false;
    const state = bladeOutlineState(gl);
    if (!state) return false;
    const program = bladeOutlineProgram(state, gl);
    if (!program) return false;
    const blurProgram = cfg.bladeSlashGlow ? bladeOutlineBlurProgram(state, gl) : null;
    const previousRenderer = {
      vp: renderer.vp,
      camPos: renderer.camPos,
      fxOn: renderer.fxOn,
      shRec: renderer.shRec,
      shRecOnly: renderer.shRecOnly,
    };
    const savedGl = bladeOutlineSaveState(gl);
    try {
      if (!bladeOutlineEnsureTarget(state, gl, width, height)) return false;
      const vao = bladeOutlineVao(state, gl);
      if (!vao) return false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, state.fbo);
      gl.viewport(0, 0, width, height);
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.colorMask(true, true, true, true);
      gl.depthMask(false);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      bladeOutlineReplaying = true;
      renderer.fxOn = false;
      renderer.shRec = null;
      renderer.shRecOnly = false;
      renderer.camPos = [0, 0, 0];
      for (const call of capture.calls) {
        renderer.vp = call.vp || previousRenderer.vp;
        if (Array.isArray(call.camPos)) renderer.camPos = call.camPos.slice(0, 3);
        const args = call.args.slice();
        if (call.kind === 'mesh') {
          const baseOptions = args[4] && typeof args[4] === 'object' ? args[4] : {};
          const maskOptions = Object.assign({}, baseOptions, { color: [1, 1, 1, 1] });
          delete maskOptions.glint;
          args[4] = maskOptions;
        } else {
          const baseOptions = args[6] && typeof args[6] === 'object' ? args[6] : {};
          const maskOptions = Object.assign({}, baseOptions, { overlay: [1, 1, 1, 1], bright: true, attach: null });
          delete maskOptions.glint;
          args[6] = maskOptions;
        }
        call.draw.apply(renderer, args);
      }
      bladeOutlineReplaying = false;
      renderer.vp = previousRenderer.vp;
      renderer.camPos = previousRenderer.camPos;
      renderer.fxOn = previousRenderer.fxOn;
      renderer.shRec = previousRenderer.shRec;
      renderer.shRecOnly = previousRenderer.shRecOnly;
      let glowActive = false;
      if (cfg.bladeSlashGlow && blurProgram && bladeOutlineEnsureGlowTarget(state, gl, width, height)) {
        const glowTap = bladeOutlineGlowRadius(height) / 6;
        const glowWidth = state.glowWidth, glowHeight = state.glowHeight;
        gl.disable(gl.SCISSOR_TEST);
        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);
        gl.colorMask(true, true, true, true);
        gl.depthMask(false);
        gl.viewport(0, 0, glowWidth, glowHeight);
        gl.bindVertexArray(vao);
        gl.useProgram(blurProgram.program);
        gl.uniform1i(blurProgram.uniforms.tex, 0);
        gl.uniform2f(blurProgram.uniforms.uvScale, 1 / glowWidth, 1 / glowHeight);
        gl.uniform2f(blurProgram.uniforms.step, glowTap / width, 0);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, state.tex);
        gl.bindFramebuffer(gl.FRAMEBUFFER, state.glowFboA);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.useProgram(blurProgram.program);
        gl.uniform1i(blurProgram.uniforms.tex, 0);
        gl.uniform2f(blurProgram.uniforms.uvScale, 1 / glowWidth, 1 / glowHeight);
        gl.uniform2f(blurProgram.uniforms.step, 0, glowTap / height);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, state.glowTexA);
        gl.bindFramebuffer(gl.FRAMEBUFFER, state.glowFboB);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        glowActive = true;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, savedGl.framebuffer || null);
      if (Array.isArray(savedGl.viewport)) gl.viewport(savedGl.viewport[0], savedGl.viewport[1], savedGl.viewport[2], savedGl.viewport[3]);
      if (savedGl.scissor) gl.enable(gl.SCISSOR_TEST); else gl.disable(gl.SCISSOR_TEST);
      if (savedGl.cullFace) gl.enable(gl.CULL_FACE); else gl.disable(gl.CULL_FACE);
      gl.colorMask(true, true, true, true);
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(program.program);
      gl.uniform1i(program.uniforms.mask, 0);
      gl.uniform1i(program.uniforms.glowTex, 1);
      gl.uniform2f(program.uniforms.texel, 1 / width, 1 / height);
      gl.uniform1f(program.uniforms.radius, bladeOutlineRadius(height));
      const color = bladeOutlineColor();
      gl.uniform3f(program.uniforms.color, color[0], color[1], color[2]);
      gl.uniform1f(program.uniforms.opacity, BLADE_OUTLINE_STRENGTH);
      gl.uniform1f(program.uniforms.glow, glowActive ? 1 : 0);
      gl.uniform1f(program.uniforms.glowOpacity, BLADE_OUTLINE_GLOW_STRENGTH);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, state.tex);
      if (gl.TEXTURE1 !== undefined) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, glowActive ? state.glowTexB : state.tex);
        gl.activeTexture(gl.TEXTURE0);
      }
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    } catch (error) {
      return false;
    } finally {
      bladeOutlineReplaying = false;
      renderer.vp = previousRenderer.vp;
      renderer.camPos = previousRenderer.camPos;
      renderer.fxOn = previousRenderer.fxOn;
      renderer.shRec = previousRenderer.shRec;
      renderer.shRecOnly = previousRenderer.shRecOnly;
      bladeOutlineRestoreState(gl, savedGl);
    }
  }

  function bladeOutlineHand(game, original, args) {
    if (!cfg.bladeSlash) return original.apply(game, args);
    const renderer = game && game.renderer;
    if (!renderer || !renderer.gl || typeof renderer.drawMesh !== 'function' || typeof renderer.drawModel !== 'function') {
      return original.apply(game, args);
    }
    const previous = bladeOutlineCapture;
    const capture = { renderer, calls: [] };
    bladeOutlineCapture = capture;
    let result;
    try {
      result = original.apply(game, args);
    } finally {
      bladeOutlineCapture = previous;
    }
    if (capture.calls.length) {
      try { bladeOutlineRender(capture); } catch (error) { }
    }
    return result;
  }

  function bladeOutlineMark(wrapped, original) {
    wrapped.__erbiumBladeOutline = true;
    for (const key of ['xzo', 'vlw', 'xze3d', 'vlwl']) if (original && original[key]) wrapped[key] = original[key];
    return wrapped;
  }

  function installBladeSlashHooks() {
    const rendererCtor = bladeOutlineCtor('Renderer');
    const rendererProto = rendererCtor && rendererCtor.prototype;
    if (rendererProto) {
      if (typeof rendererProto.drawModel === 'function' && !rendererProto.drawModel.__erbiumBladeOutline) {
        const original = rendererProto.drawModel;
        const wrapped = bladeOutlineMark(function () {
          if (cfg.bladeSlash) bladeOutlineRecord('model', this, original, arguments);
          return original.apply(this, arguments);
        }, original);
        if (original.__erbiumPlayerHighlight) wrapped.__erbiumPlayerHighlight = true;
        rendererProto.drawModel = wrapped;
      }
      if (typeof rendererProto.drawMesh === 'function' && !rendererProto.drawMesh.__erbiumBladeOutline) {
        const original = rendererProto.drawMesh;
        const wrapped = bladeOutlineMark(function () {
          if (cfg.bladeSlash) bladeOutlineRecord('mesh', this, original, arguments);
          return original.apply(this, arguments);
        }, original);
        rendererProto.drawMesh = wrapped;
      }
    }
    const gameCtor = bladeOutlineCtor('Game');
    const gameProto = gameCtor && gameCtor.prototype;
    if (gameProto) {
      for (const method of ['drawHand', 'drawHandStack']) {
        if (typeof gameProto[method] !== 'function' || gameProto[method].__erbiumBladeOutline) continue;
        const original = gameProto[method];
        const wrapped = bladeOutlineMark(function () {
          return bladeOutlineHand(this, original, arguments);
        }, original);
        gameProto[method] = wrapped;
      }
    }
    return true;
  }

  function updateBladeSlash() {
    installBladeSlashHooks();
  }
