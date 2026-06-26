const identityState = {
  started: false,
  running: false,
  currentId: "",
  lastAnnouncedId: "",
};

const identityVideo = document.getElementById("identityVideo");
const identityLabel = document.getElementById("identityLabel");
const identityHint = document.getElementById("identityHint");
const cameraButton = document.getElementById("cameraButton");
const manualIdentity = document.getElementById("manualIdentity");
const identityAnswerText = document.getElementById("answerText");

function setIdentity(personId, source = "face", distance = null) {
  const meta = DingDangFaces.PERSON_META[personId] || DingDangFaces.PERSON_META.unknown;
  identityState.currentId = meta.id;
  window.DingDangCurrentPerson = meta;
  identityLabel.textContent = meta.label;
  const distanceText = typeof distance === "number" ? `，距离 ${distance.toFixed(2)}` : "";
  identityHint.textContent =
    source === "manual"
      ? `${meta.label}，手动选择身份。${meta.memory}`
      : `${meta.label}${distanceText}。${meta.memory}`;

  if (meta.id !== identityState.lastAnnouncedId && ["father", "son", "unknown"].includes(meta.id)) {
    identityState.lastAnnouncedId = meta.id;
    if (identityAnswerText) identityAnswerText.textContent = meta.greeting;
    if (typeof window.setMood === "function") setMood(meta.id === "unknown" ? "thinking" : "happy");
    if (typeof window.playAction === "function") playAction(meta.id === "unknown" ? "think" : "happy");
  }
}

function showManualIdentity(reason) {
  manualIdentity.hidden = false;
  if (cameraButton) {
    cameraButton.hidden = false;
    cameraButton.disabled = false;
    cameraButton.textContent = "重新识别";
  }
  identityHint.textContent = `${reason} 可以先手动选择身份。`;
  const saved = DingDangFaces.getManualIdentity();
  if (saved) setIdentity(saved, "manual");
}

async function startIdentityCamera() {
  if (!window.DingDangFaces) {
    showManualIdentity("人脸识别模块未加载。");
    return;
  }

  try {
    if (cameraButton) {
      cameraButton.disabled = true;
      cameraButton.textContent = "识别中";
    }
    manualIdentity.hidden = true;
    identityHint.textContent = "叮当猫正在自动打开前置摄像头识别身份...";
    await DingDangFaces.loadFaceModels();
    await DingDangFaces.startCamera(identityVideo);
    identityState.started = true;
    identityState.running = true;
    if (cameraButton) {
      cameraButton.textContent = "识别中";
      cameraButton.hidden = true;
    }
    identityHint.textContent = "正在本机识别人脸，不上传云端。";
    identifyLoop();
  } catch (error) {
    showManualIdentity(error.message || "摄像头不可用。");
  }
}

async function identifyLoop() {
  if (!identityState.running) return;
  try {
    const result = await DingDangFaces.identifyFace(identityVideo);
    if (result.personId === "none") {
      identityLabel.textContent = "未检测到人脸";
      identityHint.textContent = "请把前置摄像头对准人脸。";
    } else if (result.personId === "unknown") {
      setIdentity("unknown", "face", result.distance);
    } else {
      setIdentity(result.personId, "face", result.distance);
    }
  } catch (error) {
    showManualIdentity(error.message || "识别失败。");
    identityState.running = false;
  }
  window.setTimeout(identifyLoop, identityState.currentId && identityState.currentId !== "unknown" ? 2200 : 900);
}

if (cameraButton) cameraButton.addEventListener("click", startIdentityCamera);

manualIdentity.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-manual-id]");
  if (!button) return;
  DingDangFaces.setManualIdentity(button.dataset.manualId);
  setIdentity(button.dataset.manualId, "manual");
});

const savedManual = DingDangFaces?.getManualIdentity?.();
if (savedManual) {
  setIdentity(savedManual, "manual");
}

window.addEventListener("load", () => {
  window.setTimeout(() => {
    if (!identityState.started) startIdentityCamera();
  }, 650);
});
