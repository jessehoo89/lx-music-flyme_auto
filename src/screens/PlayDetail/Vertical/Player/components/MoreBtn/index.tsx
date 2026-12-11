import { useRef } from 'react'
import { createStyle } from '@/utils/tools'
import { View } from 'react-native'
import PlayQueue, { type PlayQueueType } from '@/screens/PlayDetail/components/PlayQueue'
import PlayModeBtn from './PlayModeBtn'
import MusicAddBtn from './MusicAddBtn'
import CommentBtn from './CommentBtn'
import Btn from './Btn'

const PlayQueueBtn = () => {
  const queueRef = useRef<PlayQueueType>(null)
  return (
    <>
      <Btn icon="menu" onPress={() => { queueRef.current?.show() }} />
      <PlayQueue ref={queueRef} />
    </>
  )
}

export default () => {
  return (
    <View style={styles.container}>
      <MusicAddBtn />
      <PlayQueueBtn />
      <PlayModeBtn />
      <CommentBtn />
    </View>
  )
}


const styles = createStyle({
  container: {
    // flexShrink: 0,
    // flexGrow: 0,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    // backgroundColor: 'rgba(0,0,0,0.1)',
  },
})
