import { useRef } from 'react'
import { createStyle } from '@/utils/tools'
import { View } from 'react-native'
import PlayQueue, { type PlayQueueType } from '@/screens/PlayDetail/components/PlayQueue'
import Btn from './Btn'
import PlayModeBtn from './PlayModeBtn'
import MusicAddBtn from './MusicAddBtn'
import TimeoutExitBtn from './TimeoutExitBtn'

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
      <TimeoutExitBtn />
      <MusicAddBtn />
      <PlayModeBtn />
      <PlayQueueBtn />
    </View>
  )
}


const styles = createStyle({
  container: {
    flexShrink: 0,
    flexGrow: 0,
    flexDirection: 'column',
    alignItems: 'center',
    // backgroundColor: 'rgba(0,0,0,0.1)',
    justifyContent: 'center',
    position: 'absolute',
    height: '100%',
    left: 0,
    gap: 16,
    zIndex: 1,
  },
})
