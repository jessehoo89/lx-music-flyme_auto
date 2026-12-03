import { useLrcPlay } from '@/plugins/lyric'
import { useIsPlay, useStatusText } from '@/store/player/hook'
// import { createStyle } from '@/utils/tools'
import Text from '@/components/common/Text'
import { isCarScreen } from '@/utils/pixelRatio'
import { createStyle } from '@/utils/tools'


export default ({ autoUpdate }: { autoUpdate: boolean }) => {
  const { text } = useLrcPlay(autoUpdate)
  const statusText = useStatusText()
  const isPlay = useIsPlay()
  // console.log('render status')

  const status = isPlay ? text : statusText

  return <Text numberOfLines={1} size={isCarScreen ? 18 : 12} style={isCarScreen ? styles.carText : undefined}>{status}</Text>
}

const styles = createStyle({
  carText: {
    includeFontPadding: false,
    // 同上：createStyle 会再缩放，传设计稿单位 22
    lineHeight: 22,
  },
})

// const styles = createStyle({
//   text: {
//     // fontSize: 10,
//     // lineHeight: 18,
//     // height: 18,
//     // height: '100%',
//     // backgroundColor: 'rgba(0,0,0,0.2)',
//   },
// })
