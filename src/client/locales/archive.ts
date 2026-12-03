/** Copy of archived-item lists and archive controls. */

/** English archive copy. */
export const en = {
  'archive.label': 'Archived',
  'archive.counted': 'Archived ({count})',
  'archive.pageLabel': 'Archived items',
  'archive.pageCounted': 'Archived items ({count})',
  'archive.loading': 'Loading archived items…',
  'archive.loadError': 'Could not load archived items.',
  'archive.retry': 'Retry',
  'archive.more': 'Show more',
  'archive.restore': 'Restore {label}',
  'archive.restoreShort': 'Restore',
  'archive.action': 'Archive {label}',
  'archive.failed': 'Could not archive {label}. Try again.',
  'archive.restoreFailed': 'Could not restore {label}. Try again.',
  'archive.reason.done': 'Done {time}',
  'archive.reason.closed': 'Closed {time}',
  'archive.reason.dropped': 'Dropped {time}',
  'archive.reason.user': 'Archived {time}',
}

/** Keys shared by every archive dictionary. */
export type ArchiveLocaleKey = keyof typeof en

/** Chinese archive copy. */
export const zh: Record<ArchiveLocaleKey, string> = {
  'archive.label': '已归档',
  'archive.counted': '已归档（{count}）',
  'archive.pageLabel': '已归档项目',
  'archive.pageCounted': '已归档项目（{count}）',
  'archive.loading': '正在加载已归档项目…',
  'archive.loadError': '无法加载已归档项目。',
  'archive.retry': '重试',
  'archive.more': '显示更多',
  'archive.restore': '恢复 {label}',
  'archive.restoreShort': '恢复',
  'archive.action': '归档 {label}',
  'archive.failed': '无法归档 {label}，请重试',
  'archive.restoreFailed': '无法恢复 {label}，请重试',
  'archive.reason.done': '已完成 {time}',
  'archive.reason.closed': '已关闭 {time}',
  'archive.reason.dropped': '已丢弃 {time}',
  'archive.reason.user': '已归档 {time}',
}

/** Japanese archive copy. */
export const ja: Record<ArchiveLocaleKey, string> = {
  'archive.label': 'アーカイブ済み',
  'archive.counted': 'アーカイブ済み（{count}）',
  'archive.pageLabel': 'アーカイブ済み項目',
  'archive.pageCounted': 'アーカイブ済み項目（{count}）',
  'archive.loading': 'アーカイブ済み項目を読み込み中…',
  'archive.loadError': 'アーカイブ済み項目を読み込めませんでした。',
  'archive.retry': '再試行',
  'archive.more': 'さらに表示',
  'archive.restore': '{label} を復元',
  'archive.restoreShort': '復元',
  'archive.action': '{label} をアーカイブ',
  'archive.failed': '{label} をアーカイブできませんでした。もう一度お試しください。',
  'archive.restoreFailed': '{label} を復元できませんでした。もう一度お試しください。',
  'archive.reason.done': '完了 {time}',
  'archive.reason.closed': 'クローズ {time}',
  'archive.reason.dropped': '破棄 {time}',
  'archive.reason.user': 'アーカイブ {time}',
}

/** Spanish archive copy. */
export const es: Record<ArchiveLocaleKey, string> = {
  'archive.label': 'Archivado',
  'archive.counted': 'Archivado ({count})',
  'archive.pageLabel': 'Elementos archivados',
  'archive.pageCounted': 'Elementos archivados ({count})',
  'archive.loading': 'Cargando elementos archivados…',
  'archive.loadError': 'No se pudieron cargar los elementos archivados.',
  'archive.retry': 'Reintentar',
  'archive.more': 'Mostrar más',
  'archive.restore': 'Restaurar {label}',
  'archive.restoreShort': 'Restaurar',
  'archive.action': 'Archivar {label}',
  'archive.failed': 'No se pudo archivar {label}. Inténtalo de nuevo.',
  'archive.restoreFailed': 'No se pudo restaurar {label}. Inténtalo de nuevo.',
  'archive.reason.done': 'Completado {time}',
  'archive.reason.closed': 'Cerrado {time}',
  'archive.reason.dropped': 'Descartado {time}',
  'archive.reason.user': 'Archivado {time}',
}

/** French archive copy. */
export const fr: Record<ArchiveLocaleKey, string> = {
  'archive.label': 'Archivé',
  'archive.counted': 'Archivé ({count})',
  'archive.pageLabel': 'Éléments archivés',
  'archive.pageCounted': 'Éléments archivés ({count})',
  'archive.loading': 'Chargement des éléments archivés…',
  'archive.loadError': 'Impossible de charger les éléments archivés.',
  'archive.retry': 'Réessayer',
  'archive.more': 'Afficher plus',
  'archive.restore': 'Restaurer {label}',
  'archive.restoreShort': 'Restaurer',
  'archive.action': 'Archiver {label}',
  'archive.failed': 'Impossible d’archiver {label}. Réessayez.',
  'archive.restoreFailed': 'Impossible de restaurer {label}. Réessayez.',
  'archive.reason.done': 'Terminé {time}',
  'archive.reason.closed': 'Fermé {time}',
  'archive.reason.dropped': 'Abandonné {time}',
  'archive.reason.user': 'Archivé {time}',
}

/** German archive copy. */
export const de: Record<ArchiveLocaleKey, string> = {
  'archive.label': 'Archiviert',
  'archive.counted': 'Archiviert ({count})',
  'archive.pageLabel': 'Archivierte Elemente',
  'archive.pageCounted': 'Archivierte Elemente ({count})',
  'archive.loading': 'Archivierte Elemente werden geladen…',
  'archive.loadError': 'Archivierte Elemente konnten nicht geladen werden.',
  'archive.retry': 'Erneut versuchen',
  'archive.more': 'Mehr anzeigen',
  'archive.restore': '{label} wiederherstellen',
  'archive.restoreShort': 'Wiederherstellen',
  'archive.action': '{label} archivieren',
  'archive.failed': '{label} konnte nicht archiviert werden. Versuche es erneut.',
  'archive.restoreFailed': '{label} konnte nicht wiederhergestellt werden. Versuche es erneut.',
  'archive.reason.done': 'Erledigt {time}',
  'archive.reason.closed': 'Geschlossen {time}',
  'archive.reason.dropped': 'Verworfen {time}',
  'archive.reason.user': 'Archiviert {time}',
}

/** Russian archive copy. */
export const ru: Record<ArchiveLocaleKey, string> = {
  'archive.label': 'Архив',
  'archive.counted': 'Архив ({count})',
  'archive.pageLabel': 'Архивные элементы',
  'archive.pageCounted': 'Архивные элементы ({count})',
  'archive.loading': 'Загрузка архивных элементов…',
  'archive.loadError': 'Не удалось загрузить архивные элементы.',
  'archive.retry': 'Повторить',
  'archive.more': 'Показать ещё',
  'archive.restore': 'Восстановить {label}',
  'archive.restoreShort': 'Восстановить',
  'archive.action': 'Архивировать {label}',
  'archive.failed': 'Не удалось архивировать {label}. Повторите попытку.',
  'archive.restoreFailed': 'Не удалось восстановить {label}. Повторите попытку.',
  'archive.reason.done': 'Выполнено {time}',
  'archive.reason.closed': 'Закрыто {time}',
  'archive.reason.dropped': 'Отброшено {time}',
  'archive.reason.user': 'Архивировано {time}',
}

/** Portuguese archive copy. */
export const pt: Record<ArchiveLocaleKey, string> = {
  'archive.label': 'Arquivado',
  'archive.counted': 'Arquivado ({count})',
  'archive.pageLabel': 'Itens arquivados',
  'archive.pageCounted': 'Itens arquivados ({count})',
  'archive.loading': 'Carregando itens arquivados…',
  'archive.loadError': 'Não foi possível carregar os itens arquivados.',
  'archive.retry': 'Tentar novamente',
  'archive.more': 'Mostrar mais',
  'archive.restore': 'Restaurar {label}',
  'archive.restoreShort': 'Restaurar',
  'archive.action': 'Arquivar {label}',
  'archive.failed': 'Não foi possível arquivar {label}. Tente novamente.',
  'archive.restoreFailed': 'Não foi possível restaurar {label}. Tente novamente.',
  'archive.reason.done': 'Concluído {time}',
  'archive.reason.closed': 'Fechado {time}',
  'archive.reason.dropped': 'Descartado {time}',
  'archive.reason.user': 'Arquivado {time}',
}
