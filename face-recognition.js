const FACE_DB_NAME = "dingdangFaceDB";
const FACE_DB_VERSION = 1;
const FACE_STORE_NAME = "people";
const FACE_MODEL_URLS = ["/vendor/face-api/models", "./vendor/face-api/models", "vendor/face-api/models"];
const FACE_THRESHOLD = 0.52;

const PERSON_META = {
  father: {
    id: "father",
    label: "主人",
    greeting: "主人，我看到你了。",
    memory: "主人偏好：全球金融、美股、宏观、ETF。回答可以更专业。",
  },
  son: {
    id: "son",
    label: "可可",
    greeting: "可可，你回来啦。" ,
    memory: "可可偏好：解释要更简单、更鼓励，不给复杂投资建议。",
  },
  unknown: {
    id: "unknown",
    label: "陌生人",
    greeting: "你好，我还不认识你。",
    memory: "未知身份，只提供通用说明。",
  },
  none: {
    id: "none",
    label: "未检测到人脸",
    greeting: "我还没有看到人脸。",
    memory: "没有身份信息。",
  },
};

let modelsLoaded = false;
let modelLoadingPromise = null;

function ensureFaceApi() {
  if (!window.faceapi) {
    throw new Error("face-api.js 未加载");
  }
}

async function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = window.setTimeout(() => reject(new Error(`${label} 超时，请检查模型文件或网络。`)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    window.clearTimeout(timer);
  }
}

async function loadFaceModels() {
  if (modelsLoaded) return;
  if (modelLoadingPromise) return modelLoadingPromise;

  modelLoadingPromise = (async () => {
    ensureFaceApi();

    let lastError = null;
    for (const modelUrl of FACE_MODEL_URLS) {
      try {
        window.DingDangFaceModelUrl = modelUrl;
        window.dispatchEvent(new CustomEvent("dingdang-face-model-status", {detail: `正在加载检测模型：${modelUrl}`}));
        await withTimeout(faceapi.nets.tinyFaceDetector.loadFromUri(modelUrl), 60000, `加载检测模型 ${modelUrl}`);

        window.dispatchEvent(new CustomEvent("dingdang-face-model-status", {detail: "正在加载五官定位模型..."}));
        await withTimeout(faceapi.nets.faceLandmark68Net.loadFromUri(modelUrl), 90000, `加载五官定位模型 ${modelUrl}`);

        window.dispatchEvent(new CustomEvent("dingdang-face-model-status", {detail: "正在加载身份识别模型，首次加载可能需要 1-2 分钟..."}));
        await withTimeout(faceapi.nets.faceRecognitionNet.loadFromUri(modelUrl), 180000, `加载身份识别模型 ${modelUrl}`);

        modelsLoaded = true;
        window.dispatchEvent(new CustomEvent("dingdang-face-model-status", {detail: `模型已加载：${modelUrl}`}));
        return;
      } catch (error) {
        lastError = error;
        window.dispatchEvent(new CustomEvent("dingdang-face-model-status", {detail: `模型路径失败，正在重试：${error.message || error}`}));
      }
    }
    throw lastError || new Error("人脸模型加载失败");
  })();

  try {
    return await modelLoadingPromise;
  } finally {
    if (!modelsLoaded) modelLoadingPromise = null;
  }
}

function getDetectorOptions() {
  return new faceapi.TinyFaceDetectorOptions({
    inputSize: 224,
    scoreThreshold: 0.45,
  });
}

function openFaceDB() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error("当前 Safari 不支持 IndexedDB"));
      return;
    }
    const request = indexedDB.open(FACE_DB_NAME, FACE_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(FACE_STORE_NAME)) {
        db.createObjectStore(FACE_STORE_NAME, {keyPath: "id"});
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("打开 IndexedDB 失败"));
  });
}

async function withFaceStore(mode, fn) {
  const db = await openFaceDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(FACE_STORE_NAME, mode);
    const store = tx.objectStore(FACE_STORE_NAME);
    let result;
    tx.oncomplete = () => {
      db.close();
      resolve(result);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error("IndexedDB 操作失败"));
    };
    result = fn(store);
  });
}

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("IndexedDB 请求失败"));
  });
}

async function getPersonRecord(personId) {
  return withFaceStore("readonly", (store) => requestToPromise(store.get(personId)));
}

async function getAllPersonRecords() {
  return withFaceStore("readonly", (store) => requestToPromise(store.getAll()));
}

async function savePersonDescriptors(personId, descriptors) {
  const meta = PERSON_META[personId];
  if (!meta) throw new Error(`未知 personId: ${personId}`);
  const record = {
    id: personId,
    label: meta.label,
    descriptors: descriptors.map((descriptor) => Array.from(descriptor)),
    updatedAt: new Date().toISOString(),
  };
  await withFaceStore("readwrite", (store) => {
    store.put(record);
  });
  return record;
}

async function clearPersonDescriptors(personId) {
  await withFaceStore("readwrite", (store) => {
    store.delete(personId);
  });
}

async function getPersonCount(personId) {
  const record = await getPersonRecord(personId);
  return record?.descriptors?.length || 0;
}

async function createFaceMatcher() {
  await loadFaceModels();
  const records = await getAllPersonRecords();
  const labeled = records
    .filter((record) => ["father", "son"].includes(record.id))
    .filter((record) => record.descriptors?.length)
    .map(
      (record) =>
        new faceapi.LabeledFaceDescriptors(
          record.id,
          record.descriptors.map((values) => new Float32Array(values)),
        ),
    );
  if (!labeled.length) return null;
  return new faceapi.FaceMatcher(labeled, FACE_THRESHOLD);
}

async function detectSingleDescriptor(input) {
  await loadFaceModels();
  const result = await faceapi
    .detectSingleFace(input, getDetectorOptions())
    .withFaceLandmarks()
    .withFaceDescriptor();
  return result || null;
}

async function identifyFace(input) {
  const detection = await detectSingleDescriptor(input);
  if (!detection) {
    return {personId: "none", label: PERSON_META.none.label, distance: null, detection: null};
  }

  const matcher = await createFaceMatcher();
  if (!matcher) {
    return {personId: "unknown", label: "未录入", distance: null, detection};
  }

  const best = matcher.findBestMatch(detection.descriptor);
  if (best.label === "unknown") {
    return {personId: "unknown", label: PERSON_META.unknown.label, distance: best.distance, detection};
  }

  const meta = PERSON_META[best.label] || PERSON_META.unknown;
  return {personId: meta.id, label: meta.label, distance: best.distance, detection};
}

async function startCamera(video, constraints = {}) {
  if (!window.isSecureContext) {
    throw new Error("iPhone Safari 调用摄像头需要 HTTPS 页面");
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("当前 Safari 不支持 getUserMedia");
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    video: {
      facingMode: "user",
      width: {ideal: 640},
      height: {ideal: 480},
      ...constraints,
    },
    audio: false,
  });
  video.srcObject = stream;
  video.setAttribute("playsinline", "");
  video.muted = true;
  await video.play();
  return stream;
}

function stopCamera(video) {
  const stream = video?.srcObject;
  if (stream?.getTracks) stream.getTracks().forEach((track) => track.stop());
  if (video) video.srcObject = null;
}

function getManualIdentity() {
  return localStorage.getItem("dingdang.manualIdentity") || "";
}

function setManualIdentity(personId) {
  if (["father", "son", "unknown", ""].includes(personId)) {
    if (personId) localStorage.setItem("dingdang.manualIdentity", personId);
    else localStorage.removeItem("dingdang.manualIdentity");
  }
}

async function enrollVoice(personId) {
  return {personId, status: "reserved", message: "声纹录入接口已预留，第二阶段实现。"};
}

async function identifySpeaker(audioBlob) {
  return {audioBlob, personId: "unknown", status: "reserved", message: "声纹识别接口已预留，第二阶段实现。"};
}

window.DingDangFaces = {
  PERSON_META,
  FACE_THRESHOLD,
  loadFaceModels,
  getPersonRecord,
  getAllPersonRecords,
  savePersonDescriptors,
  clearPersonDescriptors,
  getPersonCount,
  detectSingleDescriptor,
  identifyFace,
  startCamera,
  stopCamera,
  getManualIdentity,
  setManualIdentity,
  enrollVoice,
  identifySpeaker,
};

window.enrollVoice = enrollVoice;
window.identifySpeaker = identifySpeaker;
