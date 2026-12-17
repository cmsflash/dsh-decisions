/** Copy of the images attached to answers and follow-ups. */

/** English images copy. */
export const en = {
  'images.attach': 'Attach images',
  'images.image': 'Image',
  'images.close': 'Close',
  'images.open': 'Open {name}',
  'images.remove': 'Remove {name}',
  'images.uploading': 'Uploading {name}…',
  'images.failed': 'Could not upload {name}: {reason}',
  'images.loadFailed': 'Could not load {name}',
  'images.unreadable': 'This thread\'s model, {model}, cannot read images. Remove the images, or switch the thread to a model that reads images.',
}

/** Keys shared by every dictionary of the area. */
export type ImagesKey = keyof typeof en

/** Chinese images copy. */
export const zh: Record<ImagesKey, string> = {
  'images.attach': '附加图片',
  'images.image': '图片',
  'images.close': '关闭',
  'images.open': '打开 {name}',
  'images.remove': '移除 {name}',
  'images.uploading': '正在上传 {name}…',
  'images.failed': '无法上传 {name}：{reason}',
  'images.loadFailed': '无法加载 {name}',
  'images.unreadable': '此会话的模型 {model} 无法读取图片。请移除图片，或将会话切换到能读取图片的模型。',
}

/** Japanese images copy. */
export const ja: Record<ImagesKey, string> = {
  'images.attach': '画像を添付',
  'images.image': '画像',
  'images.close': '閉じる',
  'images.open': '{name}を開く',
  'images.remove': '{name}を削除',
  'images.uploading': '{name}をアップロード中…',
  'images.failed': '{name}をアップロードできませんでした: {reason}',
  'images.loadFailed': '{name}を読み込めませんでした',
  'images.unreadable': 'このスレッドのモデル {model} は画像を読めません。画像を削除するか、画像を読めるモデルに切り替えてください。',
}

/** Spanish images copy. */
export const es: Record<ImagesKey, string> = {
  'images.attach': 'Adjuntar imágenes',
  'images.image': 'Imagen',
  'images.close': 'Cerrar',
  'images.open': 'Abrir {name}',
  'images.remove': 'Quitar {name}',
  'images.uploading': 'Subiendo {name}…',
  'images.failed': 'No se pudo subir {name}: {reason}',
  'images.loadFailed': 'No se pudo cargar {name}',
  'images.unreadable': 'El modelo de este hilo, {model}, no puede leer imágenes. Quita las imágenes o cambia el hilo a un modelo que lea imágenes.',
}

/** French images copy. */
export const fr: Record<ImagesKey, string> = {
  'images.attach': 'Joindre des images',
  'images.image': 'Image',
  'images.close': 'Fermer',
  'images.open': 'Ouvrir {name}',
  'images.remove': 'Retirer {name}',
  'images.uploading': 'Envoi de {name}…',
  'images.failed': 'Impossible d’envoyer {name} : {reason}',
  'images.loadFailed': 'Impossible de charger {name}',
  'images.unreadable': 'Le modèle de ce fil, {model}, ne lit pas les images. Retirez les images ou passez le fil à un modèle qui les lit.',
}

/** German images copy. */
export const de: Record<ImagesKey, string> = {
  'images.attach': 'Bilder anhängen',
  'images.image': 'Bild',
  'images.close': 'Schließen',
  'images.open': '{name} öffnen',
  'images.remove': '{name} entfernen',
  'images.uploading': '{name} wird hochgeladen…',
  'images.failed': '{name} konnte nicht hochgeladen werden: {reason}',
  'images.loadFailed': '{name} konnte nicht geladen werden',
  'images.unreadable': 'Das Modell dieses Threads, {model}, kann keine Bilder lesen. Entferne die Bilder oder wechsle zu einem Modell, das Bilder liest.',
}

/** Russian images copy. */
export const ru: Record<ImagesKey, string> = {
  'images.attach': 'Прикрепить изображения',
  'images.image': 'Изображение',
  'images.close': 'Закрыть',
  'images.open': 'Открыть {name}',
  'images.remove': 'Удалить {name}',
  'images.uploading': 'Загрузка {name}…',
  'images.failed': 'Не удалось загрузить {name}: {reason}',
  'images.loadFailed': 'Не удалось открыть {name}',
  'images.unreadable': 'Модель этой беседы, {model}, не читает изображения. Удалите изображения или выберите модель, которая их читает.',
}

/** Portuguese images copy. */
export const pt: Record<ImagesKey, string> = {
  'images.attach': 'Anexar imagens',
  'images.image': 'Imagem',
  'images.close': 'Fechar',
  'images.open': 'Abrir {name}',
  'images.remove': 'Remover {name}',
  'images.uploading': 'Enviando {name}…',
  'images.failed': 'Não foi possível enviar {name}: {reason}',
  'images.loadFailed': 'Não foi possível carregar {name}',
  'images.unreadable': 'O modelo desta conversa, {model}, não lê imagens. Remova as imagens ou mude a conversa para um modelo que leia imagens.',
}
