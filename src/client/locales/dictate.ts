/** Copy for inline and composer voice dictation. */

/** English dictation copy. */
export const en = {
  'dictate.start': 'Dictate',
  'dictate.stop': 'Stop and transcribe',
  'dictate.cancel': 'Cancel dictation',
  'dictate.dismiss': 'Dismiss',
  'dictate.retry': 'Retry dictation',
  'dictate.insert': 'Insert',
  'dictate.noMic': 'Microphone access is unavailable',
  'dictate.emptySpeech': 'No speech detected',
  'dictate.failed': 'Transcription failed',
  'dictate.conflict': 'Draft changed while transcribing',
}

/** Keys shared by every dictionary of the dictation surface. */
export type DictateKey = keyof typeof en

/** Chinese dictation copy. */
export const zh: Record<DictateKey, string> = {
  'dictate.start': '听写',
  'dictate.stop': '停止并转写',
  'dictate.cancel': '取消听写',
  'dictate.dismiss': '关闭',
  'dictate.retry': '重试听写',
  'dictate.insert': '插入',
  'dictate.noMic': '无法访问麦克风',
  'dictate.emptySpeech': '未识别到语音',
  'dictate.failed': '转写失败',
  'dictate.conflict': '转写期间草稿已变更',
}

/** Other shipped locales fall back to English strings until translated. */
export const ja: Record<DictateKey, string> = { ...en }
export const es: Record<DictateKey, string> = { ...en }
export const fr: Record<DictateKey, string> = { ...en }
export const de: Record<DictateKey, string> = { ...en }
export const ru: Record<DictateKey, string> = { ...en }
export const pt: Record<DictateKey, string> = { ...en }
