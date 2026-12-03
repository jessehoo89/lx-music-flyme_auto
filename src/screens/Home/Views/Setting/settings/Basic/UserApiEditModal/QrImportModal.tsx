import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Image, View } from 'react-native'
import Dialog, { type DialogType } from '@/components/common/Dialog'
import Text from '@/components/common/Text'
import Button from '@/components/common/Button'
import { createStyle } from '@/utils/tools'
import { useTheme } from '@/store/theme/hook'
import { useI18n } from '@/lang'
import { httpFetch } from '@/utils/request'
import {
  generateQrCode,
  onLocalImportEvent,
  startLocalImportServer,
  stopLocalImportServer,
} from '@/utils/nativeModules/localImportServer'
import { handleImportScript } from './action'

const SERVER_PORT = 32123

export interface QrImportModalType {
  show: () => void
}

export default forwardRef<QrImportModalType, {}>((props, ref) => {
  const dialogRef = useRef<DialogType>(null)
  const [visible, setVisible] = useState(false)
  const [qr, setQr] = useState('')
  const [url, setUrl] = useState('')
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(false)
  const sessionRef = useRef(0)
  const subscriptionRef = useRef<{ remove: () => void } | null>(null)
  const theme = useTheme()
  const t = useI18n()

  const cleanup = useCallback(() => {
    sessionRef.current += 1
    subscriptionRef.current?.remove()
    subscriptionRef.current = null
    void stopLocalImportServer().catch(() => {})
  }, [])

  useEffect(() => cleanup, [cleanup])

  const handleHide = () => {
    cleanup()
    setVisible(false)
  }

  const handleShow = () => {
    dialogRef.current?.setVisible(true)
    const session = ++sessionRef.current
    setLoading(true)
    setQr('')
    setUrl('')
    setStatus(t('user_api_qr_loading'))

    subscriptionRef.current?.remove()
    subscriptionRef.current = onLocalImportEvent(event => {
      if (sessionRef.current !== session) return
      setStatus(t('user_api_qr_received'))
      if (event.type === 'url') {
        httpFetch(event.value).promise.then(resp => {
          if (sessionRef.current !== session) return
          void handleImportScript(resp.body as string)
        }).catch((err: any) => {
          if (sessionRef.current === session) setStatus(t('user_api_import_failed_tip', { message: err.message }))
        })
      } else {
        void handleImportScript(event.value)
      }
    })

    const token = Math.random().toString(36).slice(2, 10)
    void startLocalImportServer(SERVER_PORT, token).then(async(result) => {
      if (sessionRef.current !== session) return
      if (!result.ip) {
        setStatus(t('user_api_qr_no_ip'))
        setLoading(false)
        return
      }
      setUrl(result.url)
      setStatus(t('user_api_qr_waiting'))
      const image = await generateQrCode(result.url, 240)
      if (sessionRef.current !== session) return
      setQr(image)
      setLoading(false)
    }).catch((err: any) => {
      if (sessionRef.current !== session) return
      setStatus(t('user_api_qr_start_failed', { message: err.message }))
      setLoading(false)
    })
  }

  useImperativeHandle(ref, () => ({
    show() {
      if (visible) {
        dialogRef.current?.setVisible(true)
        return
      }
      setVisible(true)
      requestAnimationFrame(() => {
        handleShow()
      })
    },
  }))

  return (
    visible
      ? (
          <Dialog ref={dialogRef} onHide={handleHide} title={t('user_api_qr_title')}>
            <View style={styles.content}>
              <Text style={styles.tip} size={13}>{t('user_api_qr_tip')}</Text>
              {
                loading
                  ? <Text style={styles.status} size={13} color={theme['c-font-label']}>{t('user_api_qr_loading')}</Text>
                  : qr
                    ? <Image source={{ uri: qr }} style={styles.qr} />
                    : null
              }
              {
                url
                  ? <Text selectable style={styles.url} size={11} color={theme['c-font-label']}>{t('user_api_qr_http_tip', { url })}</Text>
                  : null
              }
              <Text style={styles.status} size={12} color={theme['c-font-label']}>{status}</Text>
            </View>
            <View style={styles.btns}>
              <Button style={{ ...styles.btn, backgroundColor: theme['c-button-background'] }} onPress={() => dialogRef.current?.setVisible(false)}>
                <Text size={14} color={theme['c-button-font']}>{t('close')}</Text>
              </Button>
            </View>
          </Dialog>
        )
      : null
  )
})

const styles = createStyle({
  content: {
    flexShrink: 1,
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 6,
    alignItems: 'center',
  },
  tip: {
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 12,
  },
  qr: {
    width: 240,
    height: 240,
    borderRadius: 6,
    backgroundColor: '#fff',
  },
  url: {
    marginTop: 10,
    textAlign: 'center',
    lineHeight: 16,
  },
  status: {
    marginTop: 10,
    textAlign: 'center',
  },
  btns: {
    flexDirection: 'row',
    justifyContent: 'center',
    paddingBottom: 15,
    paddingHorizontal: 15,
  },
  btn: {
    flex: 1,
    padding: 10,
    alignItems: 'center',
    borderRadius: 4,
  },
})
