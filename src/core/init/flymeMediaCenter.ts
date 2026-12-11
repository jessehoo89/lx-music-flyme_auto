import { flymeMediaCenter } from '@/utils/nativeModules/flymeMediaCenter'
import playerState from '@/store/player/state'
import { addLrcPlayHook } from '@/plugins/lyric'
import { pause, play, playNext, playPrev, collectMusic, uncollectMusic, playListById } from '@/core/player/player'
import { getListMusicSync } from '@/utils/listManage'
import { LIST_IDS } from '@/config/constant'

/**
 * 让 LX Music 自己成为车机媒体中心音源。
 *
 * 播放状态、曲目、封面、歌词直接取自 playerState（落雪的一手数据），
 * 不再经过 MediaSession，也不再依赖外部车机助手进程。
 */
let isInited = false
/** 当前歌词行由 RN 层歌词播放器直接给出，不依赖「显示蓝牙歌词」开关。 */
let currentLyricLine = ''

const handleLyricLine = (_line: number, text: string) => {
  currentLyricLine = text ?? ''
  flymeMediaCenter.updateLyricLine(currentLyricLine)
}

const toSeconds = (v: any) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0
  if (typeof v === 'string') {
    if (v.includes(':')) {
      const parts = v.split(':').map(Number)
      if (parts.length === 2 && parts.every(n => Number.isFinite(n))) return parts[0] * 60 + parts[1]
      if (parts.length === 3 && parts.every(n => Number.isFinite(n))) return parts[0] * 3600 + parts[1] * 60 + parts[2]
    }
    const n = Number(v)
    return Number.isFinite(n) ? n : 0
  }
  return 0
}

const buildState = () => {
  const info = playerState.musicInfo
  const currentId = info.id ?? ''
  const listId = playerState.playInfo.playerListId ?? playerState.playMusicInfo.listId
  const sourceList = getListMusicSync(listId)
  const playlist = sourceList.length
    ? sourceList
    : (playerState.playedList ?? []).map(item => item.musicInfo).filter(Boolean)
  const currentIndex = playlist.findIndex(m => m?.id === currentId)
  const loveList = getListMusicSync(LIST_IDS.LOVE)
  const collected = !!currentId && loveList.some(m => m.id === currentId)
  return {
    title: info.name ?? '',
    artist: info.singer ?? '',
    album: info.album ?? '',
    artwork: info.pic ?? '',
    duration: Math.max(0, (playerState.progress.maxPlayTime || 0) * 1000),
    position: Math.max(0, (playerState.progress.nowPlayTime || 0) * 1000),
    playing: !!playerState.isPlay,
    lyric: info.lrc ?? '',
    lyricLine: currentLyricLine,
    mediaId: currentId,
    collected,
    supportCollect: true,
    positionInQueue: currentIndex >= 0 ? currentIndex : 0,
    playlist: playlist.map(m => {
      const any = m as any
      return {
        id: any?.id ?? '',
        name: any?.name ?? '',
        singer: any?.singer ?? '',
        album: any?.album ?? '',
        pic: any?.pic ?? any?.meta?.picUrl ?? '',
        interval: toSeconds(any?.interval),
        listId: listId ?? '',
      }
    }),
  }
}

const pushState = () => {
  flymeMediaCenter.updateState(buildState())
}

const pushProgress = () => {
  flymeMediaCenter.updateProgress(
    Math.max(0, (playerState.progress.nowPlayTime || 0) * 1000)
  )
}

const pushLyric = () => {
  flymeMediaCenter.updateLyric(playerState.musicInfo.lrc ?? '')
  pushState()
}

const handleAction = (action: string, event?: { uuid?: string; id?: string; index?: number }) => {
  switch (action) {
    case 'play':
      play()
      break
    case 'pause':
      void pause()
      break
    case 'next':
      void playNext()
      break
    case 'previous':
      void playPrev()
      break
    case 'collect':
      collectMusic()
      setTimeout(pushState, 300)
      break
    case 'uncollect':
      uncollectMusic()
      setTimeout(pushState, 300)
      break
    case 'playIndex': {
      const index = event?.index ?? -1
      const listId = playerState.playInfo.playerListId ?? playerState.playMusicInfo.listId
      const list = getListMusicSync(listId)
      const music = list[index]
      if (listId && music?.id) void playListById(listId, music.id)
      break
    }
    case 'playById': {
      const id = event?.id
      if (!id) break
      const listId = playerState.playInfo.playerListId ?? playerState.playMusicInfo.listId
      const list = getListMusicSync(listId)
      const music = list.find(m => m.id === id)
      if (listId && music?.id) void playListById(listId, music.id)
      break
    }
    default:
      break
  }
}

export default async() => {
  if (isInited || !flymeMediaCenter.available) return
  isInited = true

  flymeMediaCenter.init()
  flymeMediaCenter.onAction(handleAction)

  // 状态总线：曲目、播放态、进度
  global.state_event.on('playerMusicInfoChanged', () => pushState())
  global.state_event.on('playMusicInfoChanged', () => pushState())
  global.state_event.on('playStateChanged', () => pushState())
  global.state_event.on('playProgressChanged', () => pushProgress())
  global.state_event.on('playPlayedListChanged', () => pushState())
  global.state_event.on('playInfoChanged', () => pushState())
  global.app_event.on('myListMusicUpdate', () => pushState())

  // 命令总线：切歌、封面异步就绪、整篇歌词就绪
  global.app_event.on('musicToggled', () => pushState())
  global.app_event.on('picUpdated', () => pushState())
  global.app_event.on('lyricUpdated', () => pushLyric())

  // 当前歌词行：订阅 RN 层歌词播放器（由 app_event.play / 进度驱动，
  // 不经过 LyricModule 的「显示蓝牙歌词」事件开关）。
  addLrcPlayHook(handleLyricLine)

  // 初始化时主动推一次全量状态，不能只等下一次事件
  pushState()
}
