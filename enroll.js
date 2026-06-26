const video = document.getElementById("enrollVideo");
const overlay = document.getElementById("enrollOverlay");
const overlayCtx = overlay.getContext("2d");
const modelStatus = document.getElementById("modelStatus");
const captureStatus = document.getElementById("captureStatus");
const startCameraButton = document.getElementById("startCameraButton");
const testIdentifyButton = document.getElementById("testIdentifyButton");

let cameraStarted = false;
let drawing = false;

window.addEventListener("dingdang-face-model-status", (event) => {
  if (event.detail) modelStatus.textContent = event.detail;
});

async function initEnroll() {
  updateCounts();
  try {
    modelStatus.textContent = "正在加载人脸模型，首次加载可能较慢，请保持页面打开...";
    await DingDangFaces.loadFaceModels();
    modelStatus.textContent = `模型已加载：${window.DingDangFaceModelUrl || "models"}`;
  } catch (error) {
    modelStatus.textContent = `模型加载失败：${error.message}`;
    captureStatus.textContent = "模型加载失败。请确认 vendor/face-api/models 能访问，或换更快网络后刷新。";
  }
}

async function startEnrollCamera() {
  try {
    captureStatus.textContent = "正在开启前置摄像头...";
    await DingDangFaces.startCamera(video);
    cameraStarted = true;
    resizeOverlay();
    captureStatus.textContent = "摄像头已开启，正在检测人脸，请把脸放在画面中央。";
    if (!drawing) drawLoop();
  } catch (error) {
    cameraStarted = false;
    captureStatus.textContent = `摄像头不可用：${error.message}。请用 HTTPS 在 Safari/Chrome 打开，或回主页面手动选择身份。`;
  }
}

function resizeOverlay() {
  const rect = video.getBoundingClientRect();
  overlay.width = Math.max(1, Math.round(rect.width));
  overlay.height = Math.max(1, Math.round(rect.height));
}

async function drawLoop() {
  drawing = true;
  resizeOverlay();
  overlayCtx.clearRect(0, 0, overlay.width, overlay.height);
  if (cameraStarted && video.readyState >= 2) {
    try {
      const detection = await DingDangFaces.detectSingleDescriptor(video);
      if (detection?.detection?.box) {
        const dims = faceapi.matchDimensions(overlay, video, true);
        const resized = faceapi.resizeResults(detection, dims);
        faceapi.draw.drawDetections(overlay, resized);
        if (!captureStatus.textContent.includes("已采集") && !captureStatus.textContent.includes("录入完成")) {
          captureStatus.textContent = "已检测到人脸，可以点击采集。";
        }
      } else if (!captureStatus.textContent.includes("已采集") && !captureStatus.textContent.includes("录入完成")) {
        captureStatus.textContent = "正在检测人脸：请靠近一点、正对镜头、提高光线。";
      }
    } catch (error) {
      if (!captureStatus.textContent.includes("已采集")) {
        captureStatus.textContent = `检测暂时失败：${error.message || error}`;
      }
    }
  }
  window.setTimeout(drawLoop, 300);
}

async function capturePerson(personId) {
  if (!cameraStarted) await startEnrollCamera();
  if (!cameraStarted) return;

  const descriptors = [];
  captureStatus.textContent = `${DingDangFaces.PERSON_META[personId].label}：准备采集 5 张，请正对镜头。`;

  let attempts = 0;
  while (descriptors.length < 5 && attempts < 40) {
    attempts += 1;
    await wait(450);
    const result = await DingDangFaces.detectSingleDescriptor(video);
    if (!result?.descriptor) {
      captureStatus.textContent = `未检测到清晰人脸，已采集 ${descriptors.length} / 5。请靠近、提高光线。`;
      continue;
    }
    descriptors.push(result.descriptor);
    captureStatus.textContent = `${DingDangFaces.PERSON_META[personId].label}：已采集 ${descriptors.length} / 5`;
  }

  if (descriptors.length < 5) {
    captureStatus.textContent = `采集失败：只采集到 ${descriptors.length}/5。请改善光线后再试。`;
    return;
  }

  await DingDangFaces.savePersonDescriptors(personId, descriptors);
  await updateCounts();
  captureStatus.textContent = `${DingDangFaces.PERSON_META[personId].label}录入完成，已保存在本机 IndexedDB。`;
}

async function updateCounts() {
  const father = await DingDangFaces.getPersonCount("father").catch(() => 0);
  const son = await DingDangFaces.getPersonCount("son").catch(() => 0);
  document.getElementById("fatherCount").textContent = `已录入 ${father} / 5`;
  document.getElementById("sonCount").textContent = `已录入 ${son} / 5`;
}

async function testIdentify() {
  if (!cameraStarted) await startEnrollCamera();
  if (!cameraStarted) return;
  captureStatus.textContent = "正在识别...";
  const result = await DingDangFaces.identifyFace(video);
  const score = typeof result.distance === "number" ? `，距离 ${result.distance.toFixed(2)}` : "";
  captureStatus.textContent = `识别结果：${result.label}${score}`;
}

function wait(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

startCameraButton.addEventListener("click", startEnrollCamera);
testIdentifyButton.addEventListener("click", testIdentify);

document.querySelectorAll("[data-person]").forEach((button) => {
  button.addEventListener("click", () => capturePerson(button.dataset.person));
});

document.querySelectorAll("[data-clear]").forEach((button) => {
  button.addEventListener("click", async () => {
    await DingDangFaces.clearPersonDescriptors(button.dataset.clear);
    await updateCounts();
    captureStatus.textContent = "已清除本机录入数据。";
  });
});

window.addEventListener("resize", resizeOverlay);
initEnroll();
