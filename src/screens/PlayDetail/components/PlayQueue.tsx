import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { FlatList, TouchableOpacity, View } from 'react-native'
import Popup, { type PopupType } from '@/components/common/Popup'
import Text from '@/components/common/Text'
import { Icon } from '@/components/common/Icon'
import { createStyle } from '@/utils/tools'
import { scaleSizeH } from '@/utils/pixelRatio'
import { useTheme } from '@/store/theme/hook'
import { usePlayInfo, usePlayMusicInfo } from '@/store/player/hook'
import { getListMusicSync, getListMusics } from '@/utils/listManage'
import { playListById } from '@/core/player/player'
import playerState from '@/store/player/state'

export interface PlayQueueType {
  show: () => void
}

type QueueMusic = LX.Music.MusicInfo

const ITEM_HEIGHT = 40
// 样式里的高度会被 createStyle 按屏幕比例放大，getItemLayout 必须用同一个值
const ITEM_HEIGHT_PX = scaleSizeH(ITEM_HEIGHT)

// 下载列表项与普通列表项的结构不同，统一转成 MusicInfo
const toMusicInfo = (item: LX.Music.MusicInfo | LX.Download.ListItem): QueueMusic => {
  return 'progress' in item ? item.metadata.musicInfo : item
}

const QueueItem = memo(({ item, index, active, onPress }: {
  item: QueueMusic
  index: number
  active: boolean
  onPress: (item: QueueMusic) => void
}) => {
  const theme = useTheme()
  return (
    <TouchableOpacity style={styles.item} activeOpacity={0.6} onPress={() => { onPress(item) }}>
      <View style={styles.itemIndex}>
        {
          active
            ? <Icon name="play-outline" size={13} color={theme['c-primary-font']} />
            : <Text size={13} color={theme['c-300']}>{index + 1}</Text>
        }
      </View>
      <Text size={14} numberOfLines={1} style={styles.itemName} color={active ? theme['c-primary-font'] : theme['c-font']}>{item.name}</Text>
      <Text size={12} numberOfLines={1} style={styles.itemSinger} color={theme['c-500']}>{item.singer}</Text>
      <Text size={12} style={styles.itemTime} color={theme['c-300']}>{item.interval}</Text>
    </TouchableOpacity>
  )
}, (prevProps, nextProps) => {
  return !!(prevProps.item === nextProps.item &&
    prevProps.index === nextProps.index &&
    prevProps.active === nextProps.active)
})

export default forwardRef<PlayQueueType, {}>((props, ref) => {
  const theme = useTheme()
  const popupRef = useRef<PopupType>(null)
  const listRef = useRef<FlatList<QueueMusic>>(null)
  const waitScrollRef = useRef(false)
  const [version, setVersion] = useState(0)
  const playInfo = usePlayInfo()
  const playMusicInfo = usePlayMusicInfo()

  const listId = playInfo.playerListId ?? playMusicInfo.listId
  const currentId = playMusicInfo.musicInfo?.id ?? null

  // 列表内容增删时刷新
  useEffect(() => {
    const handleUpdate = () => { setVersion(v => v + 1) }
    global.app_event.on('myListMusicUpdate', handleUpdate)
    return () => {
      global.app_event.off('myListMusicUpdate', handleUpdate)
    }
  }, [])

  const list = useMemo(() => {
    if (listId) {
      // 歌单/排行榜播放时用的是临时列表（temp），内容同样在 allMusicList 里
      const musics = getListMusicSync(listId)
      if (musics.length) return musics
    }
    // 稍后播放 / 已播放的兜底
    if (playerState.tempPlayList.length) return playerState.tempPlayList.map(item => toMusicInfo(item.musicInfo))
    return playerState.playedList.map(item => toMusicInfo(item.musicInfo))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listId, version, playInfo.playerPlayIndex])

  const currentIndex = useMemo(() => {
    return currentId ? list.findIndex(item => item.id == currentId) : -1
  }, [list, currentId])

  const handlePress = useCallback((item: QueueMusic) => {
    if (!listId) return
    void playListById(listId, item.id)
    popupRef.current?.setVisible(false)
  }, [listId])

  const currentIndexRef = useRef(currentIndex)
  currentIndexRef.current = currentIndex
  const visibleRef = useRef(false)
  const returnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastAutoScrollRef = useRef(0)

  const clearReturnTimer = useCallback(() => {
    if (returnTimerRef.current) {
      clearTimeout(returnTimerRef.current)
      returnTimerRef.current = null
    }
  }, [])

  const scrollToCurrent = useCallback((animated = false) => {
    const index = currentIndexRef.current
    if (index < 0) return
    lastAutoScrollRef.current = Date.now()
    listRef.current?.scrollToIndex({
      index,
      animated,
      viewPosition: 0.3,
    })
  }, [])

  // 手动滚动停止一段时间后，自动回到当前播放位置
  const scheduleReturnToCurrent = useCallback(() => {
    clearReturnTimer()
    returnTimerRef.current = setTimeout(() => {
      returnTimerRef.current = null
      if (!visibleRef.current) return
      scrollToCurrent(true)
    }, 5000)
  }, [clearReturnTimer, scrollToCurrent])

  const handleScrollBeginDrag = useCallback(() => {
    clearReturnTimer()
  }, [clearReturnTimer])

  const handleScrollEnd = useCallback(() => {
    // 程序触发的滚动会回调同样的方法，忽略掉避免来回跳动
    if (Date.now() - lastAutoScrollRef.current < 800) return
    scheduleReturnToCurrent()
  }, [scheduleReturnToCurrent])

  useEffect(() => {
    return clearReturnTimer
  }, [clearReturnTimer])

  useImperativeHandle(ref, () => ({
    show() {
      popupRef.current?.setVisible(true)
      visibleRef.current = true
      waitScrollRef.current = true
      // 弹窗布局有延迟，多试几次保证能滚到当前播放
      setTimeout(scrollToCurrent, 0)
      setTimeout(scrollToCurrent, 150)
      setTimeout(scrollToCurrent, 400)
      // 列表可能还没加载进内存，打开时补一次异步加载
      if (listId) {
        void getListMusics(listId).then(musics => {
          if (musics.length) setVersion(v => v + 1)
        }).catch(() => {})
      }
    },
  }))

  const handleHide = useCallback(() => {
    visibleRef.current = false
    clearReturnTimer()
  }, [clearReturnTimer])

  const handleListLayout = useCallback(() => {
    if (!waitScrollRef.current) return
    waitScrollRef.current = false
    scrollToCurrent()
  }, [scrollToCurrent])

  const renderItem = useCallback(({ item, index }: { item: QueueMusic, index: number }) => {
    return <QueueItem item={item} index={index} active={index == currentIndex} onPress={handlePress} />
  }, [currentIndex, handlePress])

  const getItemLayout = useCallback((data: ArrayLike<QueueMusic> | null | undefined, index: number) => {
    return { length: ITEM_HEIGHT_PX, offset: ITEM_HEIGHT_PX * index, index }
  }, [])

  return (
    <Popup ref={popupRef} position="right" panelWidth={320} onHide={handleHide} title={`播放列表（${list.length}）`}>
      <View style={styles.container}>
        {
          list.length
            ? (
                <FlatList
                  ref={listRef}
                  style={styles.list}
                  data={list}
                  renderItem={renderItem}
                  keyExtractor={item => item.id}
                  getItemLayout={getItemLayout}
                  onLayout={handleListLayout}
                  onScrollBeginDrag={handleScrollBeginDrag}
                  onScrollEndDrag={handleScrollEnd}
                  onMomentumScrollEnd={handleScrollEnd}
                  initialNumToRender={16}
                  maxToRenderPerBatch={8}
                  windowSize={9}
                  removeClippedSubviews={true}
                />
              )
            : <Text style={styles.empty} color={theme['c-font-label']}>暂无歌曲</Text>
        }
      </View>
    </Popup>
  )
})

const styles = createStyle({
  container: {
    flexGrow: 1,
    flexShrink: 1,
  },
  list: {
    flexGrow: 1,
    flexShrink: 1,
  },
  empty: {
    paddingVertical: 30,
    textAlign: 'center',
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    height: ITEM_HEIGHT,
    paddingHorizontal: 12,
  },
  itemIndex: {
    width: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemName: {
    flexShrink: 1,
    marginRight: 8,
  },
  itemSinger: {
    flexShrink: 2,
    marginRight: 8,
  },
  itemTime: {
    minWidth: 38,
    textAlign: 'right',
  },
})
