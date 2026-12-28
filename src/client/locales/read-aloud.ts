/** Copy of the read-aloud buttons. */

/** English read-aloud copy. */
export const en = {
  'readAloud.play': 'Read {label} aloud',
  'readAloud.pause': 'Pause reading {label}',
  'readAloud.resume': 'Resume reading {label}',
  'readAloud.loading': 'Preparing audio for {label}…',
  'readAloud.failed': 'Could not play audio for {label}',
}

/** Keys shared by every dictionary of the area. */
export type ReadAloudKey = keyof typeof en

/** Chinese read-aloud copy. */
export const zh: Record<ReadAloudKey, string> = {
  'readAloud.play': '朗读 {label}',
  'readAloud.pause': '暂停朗读 {label}',
  'readAloud.resume': '继续朗读 {label}',
  'readAloud.loading': '正在准备 {label} 的语音…',
  'readAloud.failed': '无法播放 {label} 的语音',
}

/** Japanese read-aloud copy. */
export const ja: Record<ReadAloudKey, string> = {
  'readAloud.play': '{label} を読み上げる',
  'readAloud.pause': '{label} の読み上げを一時停止',
  'readAloud.resume': '{label} の読み上げを再開',
  'readAloud.loading': '{label} の音声を準備中…',
  'readAloud.failed': '{label} の音声を再生できませんでした',
}

/** Spanish read-aloud copy. */
export const es: Record<ReadAloudKey, string> = {
  'readAloud.play': 'Leer {label} en voz alta',
  'readAloud.pause': 'Pausar lectura de {label}',
  'readAloud.resume': 'Reanudar lectura de {label}',
  'readAloud.loading': 'Preparando audio de {label}…',
  'readAloud.failed': 'No se pudo reproducir el audio de {label}',
}

/** French read-aloud copy. */
export const fr: Record<ReadAloudKey, string> = {
  'readAloud.play': 'Lire {label} à voix haute',
  'readAloud.pause': 'Mettre en pause la lecture de {label}',
  'readAloud.resume': 'Reprendre la lecture de {label}',
  'readAloud.loading': 'Préparation de l’audio pour {label}…',
  'readAloud.failed': 'Impossible de lire l’audio pour {label}',
}

/** German read-aloud copy. */
export const de: Record<ReadAloudKey, string> = {
  'readAloud.play': '{label} vorlesen',
  'readAloud.pause': 'Vorlesen von {label} pausieren',
  'readAloud.resume': 'Vorlesen von {label} fortsetzen',
  'readAloud.loading': 'Audio für {label} wird vorbereitet…',
  'readAloud.failed': 'Audio für {label} konnte nicht abgespielt werden',
}

/** Russian read-aloud copy. */
export const ru: Record<ReadAloudKey, string> = {
  'readAloud.play': 'Прочитать {label} вслух',
  'readAloud.pause': 'Приостановить чтение {label}',
  'readAloud.resume': 'Продолжить чтение {label}',
  'readAloud.loading': 'Подготовка аудио для {label}…',
  'readAloud.failed': 'Не удалось воспроизвести аудио для {label}',
}

/** Portuguese read-aloud copy. */
export const pt: Record<ReadAloudKey, string> = {
  'readAloud.play': 'Ler {label} em voz alta',
  'readAloud.pause': 'Pausar leitura de {label}',
  'readAloud.resume': 'Retomar leitura de {label}',
  'readAloud.loading': 'Preparando áudio para {label}…',
  'readAloud.failed': 'Não foi possível reproduzir o áudio de {label}',
}
