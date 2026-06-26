const state = {
  recognition: null,
  isRecording: false,
  mouthTimer: null,
  mouthOpen: 0,
  mood: "idle",
  action: "wave",
  actionStartedAt: performance.now(),
  speechTimer: null,
  mediaStream: null,
  mediaRecorder: null,
  audioChunks: [],
  recordStartedAt: 0,
  activePointerId: null,
};

const avatar = document.getElementById("catAvatar");
const canvas = document.getElementById("characterCanvas");
const ctx = canvas.getContext("2d");
const statusText = document.getElementById("statusText");
const statusDot = document.getElementById("statusDot");
const answerText = document.getElementById("answerText");
const form = document.getElementById("chatForm");
const input = document.getElementById("userInput");
const voiceButton = document.getElementById("voiceButton");

const statusMap = {
  idle: ["待机中", "#2aa66a"],
  listening: ["正在听你说", "#3c7fae"],
  thinking: ["正在分析", "#d9862d"],
  speaking: ["正在回答", "#3c7fae"],
  cautious: ["风险提示", "#b66a16"],
  surprised: ["有新发现", "#d9862d"],
  sad: ["有点委屈", "#8a7a8f"],
  happy: ["完成啦", "#2aa66a"],
};

function setMood(mood) {
  state.mood = mood;
  const [label, color] = statusMap[mood] || statusMap.idle;
  statusText.textContent = label;
  statusDot.style.background = color;
  statusDot.style.boxShadow = `0 0 0 4px ${hexToRgba(color, 0.16)}`;
  avatar.className = `cat-avatar state-${mood}`;
}

function playAction(action) {
  state.action = action;
  state.actionStartedAt = performance.now();
  window.setTimeout(() => {
    if (state.action === action) state.action = "idle";
  }, action === "wave" ? 2200 : 1500);
}

function startMouthSync(text) {
  stopMouthSync();
  const chars = text.replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, "").split("");
  let i = 0;
  state.mouthTimer = window.setInterval(() => {
    const seed = chars.length ? chars[i % chars.length].charCodeAt(0) : i * 17;
    state.mouthOpen = 0.18 + (seed % 82) / 100;
    i += 1;
  }, 86);
}

function stopMouthSync() {
  if (state.mouthTimer) window.clearInterval(state.mouthTimer);
  state.mouthTimer = null;
  state.mouthOpen = 0;
}

function hexToRgba(hex, alpha) {
  const value = hex.replace("#", "");
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function ellipse(x, y, rx, ry, fill, stroke = "#14314c", lw = 7) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function roundedRect(x, y, w, h, r, fill, stroke = "#14314c", lw = 7) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function drawEye(x, y, blink, lookX, expression) {
  const happy = expression === "happy";
  const sad = expression === "sad";
  const surprised = expression === "surprised";
  const eyeScale = surprised ? 1.16 : sad ? 0.9 : 1;
  ellipse(x, y, 42 * eyeScale, 55 * eyeScale, "#fff", "#14314c", 6);
  if (happy) {
    ctx.strokeStyle = "#14314c";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(x, y + 5, 25, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
    return;
  }
  if (sad) {
    ctx.fillStyle = "rgba(20,49,76,.16)";
    ctx.fillRect(x - 38, y - 44, 76, 34);
  }
  ellipse(x + lookX, y + (sad ? 17 : 12), surprised ? 16 : 13, Math.max(4, (surprised ? 31 : 27) * (1 - blink)), "#182637", null, 0);
  ellipse(x + lookX - 5, y + 1, 4, 4, "rgba(255,255,255,.94)", null, 0);
  if (blink > 0.05) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(x, y, 42, 55, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "#fff";
    ctx.fillRect(x - 48, y - 60, 96, 118 * blink);
    ctx.restore();
  }
}

function drawBrows(cx, expression) {
  ctx.strokeStyle = "#14314c";
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.beginPath();
  if (expression === "thinking" || expression === "cautious") {
    ctx.moveTo(cx - 100, 154);
    ctx.lineTo(cx - 62, 140);
    ctx.moveTo(cx + 100, 154);
    ctx.lineTo(cx + 62, 140);
  } else if (expression === "sad") {
    ctx.moveTo(cx - 100, 142);
    ctx.lineTo(cx - 62, 158);
    ctx.moveTo(cx + 100, 142);
    ctx.lineTo(cx + 62, 158);
  } else if (expression === "surprised") {
    ctx.moveTo(cx - 98, 128);
    ctx.lineTo(cx - 62, 122);
    ctx.moveTo(cx + 98, 128);
    ctx.lineTo(cx + 62, 122);
  }
  ctx.stroke();
}

function drawWhiskers(cx, cy, side) {
  const dir = side === "left" ? -1 : 1;
  ctx.strokeStyle = "#14314c";
  ctx.lineWidth = 4.5;
  ctx.lineCap = "round";
  for (let i = -1; i <= 1; i += 1) {
    ctx.beginPath();
    ctx.moveTo(cx + dir * 28, cy + i * 29);
    ctx.lineTo(cx + dir * 128, cy + i * 23 + i * 5);
    ctx.stroke();
  }
}

function drawArm(x, y, angle, rightSide) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const grad = ctx.createLinearGradient(-70, -20, 80, 40);
  grad.addColorStop(0, "#8fc8ec");
  grad.addColorStop(1, "#2f85c5");
  roundedRect(rightSide ? -16 : -96, -21, 112, 48, 24, grad, "#14314c", 7);
  ellipse(rightSide ? 77 : -77, 2, 36, 36, "#fbfeff", "#14314c", 7);
  ctx.restore();
}

function drawMouth(x, y, open, expression) {
  const happy = expression === "happy";
  const sad = expression === "sad";
  const surprised = expression === "surprised";
  if (sad) {
    ctx.save();
    ctx.translate(x, y + 12);
    ctx.strokeStyle = "#14314c";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, 28, 34, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    ctx.restore();
    return;
  }
  if (surprised) {
    ellipse(x, y + 8, 28, 38, "#42151b", "#14314c", 7);
    ellipse(x, y + 21, 12, 10, "#ec6d78", null, 0);
    return;
  }
  const amount = Math.max(open, happy ? 0.66 : 0.04);
  const width = 48 + amount * 72;
  const height = 8 + amount * 76;
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.ellipse(0, 0, width / 2, height / 2, 0, 0, Math.PI);
  ctx.closePath();
  ctx.fillStyle = amount > 0.16 ? "#42151b" : "transparent";
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = "#14314c";
  ctx.stroke();
  if (amount > 0.22) {
    ctx.beginPath();
    ctx.ellipse(0, height * 0.18, width * 0.24, height * 0.18, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#ec6d78";
    ctx.fill();
  }
  ctx.restore();
}

function drawCharacter(now) {
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const t = now / 1000;
  const elapsed = Math.min(1, (now - state.actionStartedAt) / 1000);
  const breathe = Math.sin(t * 1.5) * 5;
  const blinkCycle = t % 4.8;
  const blink = blinkCycle > 4.45 ? Math.sin(((blinkCycle - 4.45) / 0.35) * Math.PI) : 0;
  const happy = state.mood === "happy" || state.action === "happy";
  const lookX = Math.sin(t * 0.85) * 5;

  let nod = 0;
  let lean = 0;
  let hop = 0;
  let wave = 0;
  if (state.action === "nod") nod = Math.sin(elapsed * Math.PI * 2) * 12;
  if (state.action === "listen") lean = 0.06 * Math.sin(elapsed * Math.PI);
  if (state.action === "think") lean = -0.08 * Math.sin(elapsed * Math.PI);
  if (state.action === "explain") lean = 0.05 * Math.sin(elapsed * Math.PI);
  if (state.action === "happy") hop = -38 * Math.sin(elapsed * Math.PI);
  if (state.action === "surprise") hop = -12 * Math.sin(elapsed * Math.PI);
  if (state.action === "wave") wave = Math.sin(elapsed * Math.PI * 5) * 0.38;
  if (state.mood === "thinking") lean -= 0.04;
  if (state.mood === "listening") lean += 0.03;

  const cx = 450;
  const baseY = 464 + breathe + hop + nod;

  ctx.fillStyle = "rgba(24, 48, 72, .18)";
  ctx.beginPath();
  ctx.ellipse(cx, 820, 210, 38, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(cx, baseY);
  ctx.rotate(lean);
  ctx.translate(-cx, -baseY);

  drawArm(cx - 154, 602, state.action === "surprise" ? -1.3 : -0.7, false);
  drawArm(
    cx + 154,
    602,
    state.action === "wave"
      ? -0.95 + wave
      : state.action === "think"
        ? -0.88
        : state.action === "explain"
          ? -0.35
          : state.action === "surprise"
            ? 1.3
            : 0.7,
    true
  );

  const bodyGrad = ctx.createLinearGradient(300, 540, 610, 762);
  bodyGrad.addColorStop(0, "#93cbed");
  bodyGrad.addColorStop(0.52, "#4d9bd2");
  bodyGrad.addColorStop(1, "#2d78b5");
  roundedRect(268, 546, 364, 248, 92, bodyGrad, "#14314c", 9);

  const bellyGrad = ctx.createLinearGradient(350, 586, 540, 770);
  bellyGrad.addColorStop(0, "#fff");
  bellyGrad.addColorStop(1, "#edf7fb");
  ellipse(cx, 666, 126, 108, bellyGrad, "#14314c", 7);

  roundedRect(276, 512, 348, 44, 22, "#d84247", "#14314c", 7);

  const bellGrad = ctx.createRadialGradient(426, 560, 8, cx, 583, 52);
  bellGrad.addColorStop(0, "#fff2a7");
  bellGrad.addColorStop(0.48, "#efc75c");
  bellGrad.addColorStop(1, "#a97717");
  ellipse(cx, 586, 53, 53, bellGrad, "#14314c", 7);
  ctx.strokeStyle = "#14314c";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(cx - 34, 575);
  ctx.lineTo(cx + 34, 575);
  ctx.stroke();
  ellipse(cx, 605, 8, 8, "#14314c", null, 0);

  const headGrad = ctx.createRadialGradient(350, 240, 48, 480, 350, 260);
  headGrad.addColorStop(0, "#bde1f4");
  headGrad.addColorStop(0.38, "#71add8");
  headGrad.addColorStop(1, "#2578ba");
  ellipse(cx, 328, 238, 228, headGrad, "#14314c", 10);

  const faceGrad = ctx.createLinearGradient(330, 218, 550, 518);
  faceGrad.addColorStop(0, "#fffefa");
  faceGrad.addColorStop(1, "#edf7fb");
  ellipse(cx, 370, 190, 160, faceGrad, "#14314c", 7);

  const expression =
    state.action === "surprise" || state.mood === "surprised"
      ? "surprised"
      : state.action === "sad" || state.mood === "sad"
        ? "sad"
        : happy
          ? "happy"
          : state.mood === "thinking" || state.mood === "cautious" || state.action === "think"
            ? "thinking"
            : "idle";
  drawEye(cx - 48, 196, blink, lookX + 8, expression);
  drawEye(cx + 48, 196, blink, lookX - 8, expression);

  const noseGrad = ctx.createRadialGradient(cx - 12, 276, 4, cx, 292, 34);
  noseGrad.addColorStop(0, "#fff");
  noseGrad.addColorStop(0.22, "#ff8580");
  noseGrad.addColorStop(1, "#c83e46");
  ellipse(cx, 292, 34, 34, noseGrad, "#14314c", 6);

  ctx.strokeStyle = "#14314c";
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx, 326);
  ctx.lineTo(cx, 430);
  ctx.stroke();
  drawWhiskers(cx, 360, "left");
  drawWhiskers(cx, 360, "right");
  drawMouth(cx, 438, state.mouthOpen, expression);
  drawBrows(cx, expression);

  if (state.action === "listen") drawListeningMark(cx + 172, 212, t);
  if (state.action === "think") drawThoughtMark(cx + 150, 120, t);
  if (state.action === "explain") drawExplainMark(cx + 166, 196, t);
  if (state.action === "surprise") drawSurpriseMark(cx + 152, 126, t);

  ctx.restore();
  requestAnimationFrame(drawCharacter);
}

function drawListeningMark(x, y, t) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = "rgba(31,111,168,.8)";
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  for (let i = 0; i < 3; i += 1) {
    const r = 18 + i * 16 + Math.sin(t * 4 + i) * 2;
    ctx.beginPath();
    ctx.arc(0, 0, r, -0.85, 0.85);
    ctx.stroke();
  }
  ctx.restore();
}

function drawThoughtMark(x, y, t) {
  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,.9)";
  ctx.strokeStyle = "#1f6fa8";
  ctx.lineWidth = 4;
  const bob = Math.sin(t * 2.4) * 4;
  ellipse(x, y + bob, 18, 18, "rgba(255,255,255,.92)", "#1f6fa8", 4);
  ellipse(x + 30, y - 20 + bob, 10, 10, "rgba(255,255,255,.92)", "#1f6fa8", 4);
  ctx.fillStyle = "#1f6fa8";
  ctx.font = "bold 32px sans-serif";
  ctx.fillText("?", x - 8, y + 10 + bob);
  ctx.restore();
}

function drawExplainMark(x, y, t) {
  ctx.save();
  const pulse = 0.75 + Math.sin(t * 5) * 0.12;
  ctx.globalAlpha = pulse;
  ctx.fillStyle = "#3c8fd0";
  roundedRect(x, y - 56, 72, 44, 14, "rgba(255,255,255,.82)", "#3c8fd0", 4);
  ctx.fillRect(x + 14, y - 44, 42, 5);
  ctx.fillRect(x + 14, y - 31, 32, 5);
  ctx.fillRect(x + 14, y - 18, 48, 5);
  ctx.restore();
}

function drawSurpriseMark(x, y, t) {
  ctx.save();
  ctx.strokeStyle = "#f0b331";
  ctx.lineWidth = 8;
  ctx.lineCap = "round";
  const pulse = Math.sin(t * 7) * 4;
  ctx.beginPath();
  ctx.moveTo(x, y + pulse);
  ctx.lineTo(x + 18, y - 36 + pulse);
  ctx.moveTo(x + 36, y + 8 - pulse);
  ctx.lineTo(x + 62, y - 18 - pulse);
  ctx.stroke();
  ctx.restore();
}

function buildReply(question) {
  const q = question.trim();
  if (!q) {
    return {mood: "thinking", text: "我没听清。你可以问我一个美股、ETF、利率、美元或全球宏观问题。"};
  }
  if (/(今天|现在|实时|盘前|盘后|最新|涨|跌|price|today|now)/i.test(q)) {
    return {
      mood: "cautious",
      text: "这类问题需要实时行情确认。\n\n我的判断框架是：先看指数方向，再看美债收益率、美元、科技龙头和成交量。后面接上行情 API 后，我就能直接读最新数据再回答。",
    };
  }
  if (/(降息|加息|利率|美债|10年|收益率|fed|fomc|cpi|pce|非农)/i.test(q)) {
    return {
      mood: "thinking",
      text: "利率是美股估值的核心变量。\n\n通常降息预期升温会减轻成长股估值压力，纳指和科技股更容易受益。但如果降息来自经济衰退压力，企业盈利预期也可能下修。",
    };
  }
  if (/(纳斯达克|qqq|科技|ai|半导体|nvda|amd|tsla|aapl|msft|苹果|微软|英伟达|特斯拉)/i.test(q)) {
    return {
      mood: "speaking",
      text: "科技股要同时看盈利增速和估值压力。\n\nAI需求、云业务、芯片周期和资本开支会影响盈利；利率和美元会影响估值倍数。真正要紧的是：市场预期已经给了多高的价格。",
    };
  }
  return {
    mood: "speaking",
    text: "我会从四条线拆这个问题：利率、美元、企业盈利和市场情绪。\n\n如果你给我具体股票、ETF或事件，我可以按“驱动因素、风险点、观察指标、下一步”来帮你分析。",
  };
}

function personalizeReply(text) {
  const person = window.DingDangCurrentPerson;
  if (!person || person.id === "unknown") return `你好，${text}`;
  if (person.id === "father") return `主人，${text}`;
  if (person.id === "son") return `可可，${text}`;
  return text;
}

const DINGDANG_BRAIN_URL = "https://dingdang-cat-brain.kk527658470.workers.dev/";

async function askDingDangBrain(question) {
  const person = window.DingDangCurrentPerson || {id: "unknown", label: "陌生人"};
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 30000);

  try {
    const response = await fetch(DINGDANG_BRAIN_URL, {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      signal: controller.signal,
      body: JSON.stringify({
        message: question,
        identity: person.id || "unknown",
        identityLabel: person.label || "陌生人",
        client: "dingdang-cat-web-v8",
      }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok === false) {
      throw new Error(data.error || `GPT 大脑接口错误：${response.status}`);
    }

    const replyText = data.reply || data.text || data.message || "我刚才想了一下，但没有组织好语言。你再问我一次好吗？";
    return {
      mood: data.mood || "speaking",
      text: replyText,
    };
  } finally {
    window.clearTimeout(timeout);
  }
}

async function handleQuestion(question) {
  input.value = "";
  const q = question.trim();
  if (!q) {
    answerText.textContent = "你可以先问我一句话。";
    return;
  }

  setMood("thinking");
  playAction("think");
  answerText.textContent = "我在认真想，请稍等一下喵～";

  try {
    const reply = await askDingDangBrain(q);
    answerText.textContent = reply.text;
    speak(reply.text, reply.mood);
  } catch (error) {
    console.error(error);
    const local = buildReply(q);
    const fallback = personalizeReply(
      `我的云端大脑暂时没接通，所以先用本地小脑袋回答你。\n\n${local.text}\n\n提示：请确认 dingdang-cat-brain Worker 已部署，并且 Worker 里已经设置 OPENAI_API_KEY。`
    );
    answerText.textContent = fallback;
    speak(fallback, "cautious");
  }
}

function speak(text, finalMood) {
  if (!("speechSynthesis" in window)) {
    setMood(finalMood || "idle");
    return;
  }
  window.speechSynthesis.cancel();
  window.clearTimeout(state.speechTimer);
  const utterance = new SpeechSynthesisUtterance(text.replace(/\n/g, " "));
  utterance.lang = "zh-CN";
  const voice = getPreferredVoice();
  if (voice) utterance.voice = voice;
  utterance.rate = 0.92;
  utterance.pitch = 1.14;
  utterance.onstart = () => {
    setMood("speaking");
    startMouthSync(text);
  };
  utterance.onend = () => {
    stopMouthSync();
    setMood("happy");
    playAction("happy");
    state.speechTimer = window.setTimeout(() => setMood("idle"), 900);
  };
  utterance.onerror = () => {
    stopMouthSync();
    setMood(finalMood || "idle");
  };
  window.speechSynthesis.speak(utterance);
}

function setupSpeechRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    voiceButton.textContent = "语音不可用，先打字";
    voiceButton.disabled = true;
    answerText.textContent = "这个浏览器暂不支持网页语音识别。请先用文字输入，后面可接云端 Whisper。";
    return;
  }

  const recognition = new SpeechRecognition();
  recognition.lang = "zh-CN";
  recognition.continuous = false;
  // V5: 华为/安卓 Chrome 上 interimResults 可能导致一直不结束，先只要最终文本。
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  state.recognition = recognition;
  state.isRecording = false;
  state.finalTranscript = "";
  state.interimTranscript = "";
  state.voiceStopTimer = null;
  state.voiceHardTimer = null;
  state.voiceNoResultTimer = null;
  state.forceStopRequested = false;
  state.gotSpeechResult = false;

  function clearVoiceTimers() {
    if (state.voiceStopTimer) window.clearTimeout(state.voiceStopTimer);
    if (state.voiceHardTimer) window.clearTimeout(state.voiceHardTimer);
    if (state.voiceNoResultTimer) window.clearTimeout(state.voiceNoResultTimer);
    state.voiceStopTimer = null;
    state.voiceHardTimer = null;
    state.voiceNoResultTimer = null;
  }

  function finishNoResult(message) {
    clearVoiceTimers();
    state.isRecording = false;
    voiceButton.classList.remove("is-recording");
    voiceButton.textContent = "🎤 语音输入";
    setMood("idle");
    answerText.textContent = message;
  }

  function forceStopRecognition() {
    if (!state.recognition) return;
    try {
      state.forceStopRequested = true;
      state.recognition.stop();
    } catch (_) {
      try { state.recognition.abort(); } catch (__) {}
      finishNoResult("语音识别已停止。你可以再试一次，或者先用文字输入。");
    }
  }

  voiceButton.textContent = "🎤 语音输入";
  answerText.textContent = "提示：点一下开始听，说完停顿一秒，我会自动识别。";

  recognition.onstart = () => {
    state.isRecording = true;
    state.finalTranscript = "";
    state.interimTranscript = "";
    state.forceStopRequested = false;
    state.gotSpeechResult = false;
    clearVoiceTimers();
    voiceButton.classList.add("is-recording");
    voiceButton.textContent = "正在听…";
    answerText.textContent = "我在听，请直接说话。若 8 秒内没有文字，说明当前手机浏览器没有返回语音识别结果。";
    setMood("listening");
    playAction("listen");

    // 如果安卓/华为 Chrome 启动了但一直没有返回结果，别让它无限卡住。
    state.voiceNoResultTimer = window.setTimeout(() => {
      if (!state.isRecording || state.gotSpeechResult) return;
      try { state.recognition.abort(); } catch (_) {}
      finishNoResult("这台手机浏览器没有返回语音识别结果。网页麦克风权限可能没问题，但 Web Speech 服务不可用；后续需要接云端 Whisper 才能稳定听懂。你现在可以先用文字输入。");
    }, 8000);

    // 总兜底，避免任何情况下卡住。
    state.voiceHardTimer = window.setTimeout(() => {
      if (!state.isRecording) return;
      forceStopRecognition();
    }, 12000);
  };

  recognition.onresult = (event) => {
    state.gotSpeechResult = true;
    let finalText = "";
    let interim = "";
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const text = event.results[i][0]?.transcript || "";
      if (event.results[i].isFinal) finalText += text;
      else interim += text;
    }
    if (finalText) state.finalTranscript += finalText;
    state.interimTranscript = interim;
    const shown = (state.finalTranscript + interim).trim();
    if (shown) {
      answerText.textContent = `我听到：${shown}`;
      // 有最终结果后尽快停止。
      state.voiceStopTimer = window.setTimeout(() => forceStopRecognition(), 500);
    }
  };

  recognition.onerror = (event) => {
    clearVoiceTimers();
    state.isRecording = false;
    voiceButton.classList.remove("is-recording");
    voiceButton.textContent = "🎤 语音输入";
    setMood("idle");
    const messages = {
      "not-allowed": "麦克风被拒绝了。请在浏览器网站设置里允许麦克风权限。",
      "service-not-allowed": "浏览器不允许使用语音识别服务。华为/安卓上常见原因是 Web Speech 云服务不可用，后续建议接 Whisper。",
      "no-speech": "没有识别到说话声。请靠近手机麦克风再试一次。",
      "audio-capture": "没有获取到麦克风。请检查系统麦克风权限。",
      "network": "语音识别网络连接失败。Web Speech 依赖浏览器语音服务，国内网络/部分安卓机可能不可用。后续建议接 Whisper。",
      "aborted": "语音识别已停止。",
    };
    answerText.textContent = messages[event.error] || `语音识别失败：${event.error || "未知错误"}`;
  };

  recognition.onend = () => {
    clearVoiceTimers();
    const text = (state.finalTranscript || state.interimTranscript || "").trim();
    state.isRecording = false;
    voiceButton.classList.remove("is-recording");
    voiceButton.textContent = "🎤 语音输入";

    if (!text) {
      if (state.mood === "listening") setMood("idle");
      if (!answerText.textContent.includes("失败") && !answerText.textContent.includes("拒绝") && !answerText.textContent.includes("不可用") && !answerText.textContent.includes("Whisper")) {
        answerText.textContent = "我没有听清。你可以再点一次语音输入，或者先用文字输入。";
      }
      return;
    }

    input.value = text;
    answerText.textContent = `你刚才说：${text}`;
    handleQuestion(text);
  };
}

function toggleSpeechRecognition(event) {
  event?.preventDefault?.();
  if (!state.recognition) return;

  if (state.isRecording) {
    voiceButton.textContent = "正在停止…";
    try {
      state.forceStopRequested = true;
      state.recognition.stop();
    } catch (_) {
      try { state.recognition.abort(); } catch (__) {}
      state.isRecording = false;
      voiceButton.classList.remove("is-recording");
      voiceButton.textContent = "🎤 语音输入";
    }
    return;
  }

  try {
    state.recognition.start();
  } catch (error) {
    answerText.textContent = `语音启动失败：${error.message || error}`;
    state.isRecording = false;
    voiceButton.classList.remove("is-recording");
    voiceButton.textContent = "🎤 语音输入";
  }
}

function wait(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  handleQuestion(input.value);
});

// 语音 V4：点击一次开始听，停顿后自动结束；不再使用 MediaRecorder/长按录音。
voiceButton.addEventListener("click", toggleSpeechRecognition);
voiceButton.addEventListener("contextmenu", (event) => event.preventDefault());

setupSpeechRecognition();
setMood("idle");
playAction("wave");
requestAnimationFrame(drawCharacter);

