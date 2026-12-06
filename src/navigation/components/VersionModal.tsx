import { useMemo, useState, useEffect, memo } from 'react'
import { View, ScrollView } from 'react-native'

import { compareVer } from '@/utils'

import Button from '@/components/common/Button'
import { createStyle, toast } from '@/utils/tools'
import { useTheme } from '@/store/theme/hook'
import { type VersionInfo } from '@/store/version/state'
import Text from '@/components/common/Text'
import { useI18n } from '@/lang'
import { useVersionInfo, useVersionInfoIgnoreVersionUpdated } from '@/store/version/hook'
import ModalContent from './ModalContent'
import { checkUpdate, hideModal, setIgnoreVersion } from '@/core/version'
import { updateSetting } from '@/core/common'
import { versionCode as currentVersionCode } from '../../../package.json'

const VersionItem = ({ version, desc }: VersionInfo) => {
  return (
    <View style={styles.versionItem}>
      <Text style={styles.label}>v{version}</Text>
      <Text selectable style={styles.desc}>{desc}</Text>
    </View>
  )
}

const Content = memo(({ title, newVersionInfo }: {
  title: string
  newVersionInfo: VersionInfo | null
}) => {
  const t = useI18n()

  const latestVersion = newVersionInfo
    ? `${newVersionInfo.version}${newVersionInfo.versionCode != null ? ` (${newVersionInfo.versionCode})` : ''}`
    : '-'

  const history = useMemo(() => {
    if (!newVersionInfo?.history) return []
    let arr = []
    for (const ver of newVersionInfo.history) {
      if (ver.versionCode != null) {
        if (ver.versionCode > currentVersionCode) arr.push(ver)
      } else if (compareVer(currentVer, ver.version) < 0) arr.push(ver)
    }
    return arr
  }, [newVersionInfo])

  return (
    <View style={styles.main}>
      <Text style={styles.title}>{title}</Text>
      <ScrollView style={styles.content} keyboardShouldPersistTaps={'always'}>
        <Text style={styles.label}>{t('version_label_latest_ver')}{latestVersion}</Text>
        <Text style={styles.label}>{t('version_label_current_ver')}{currentVer} ({currentVersionCode})</Text>
        {
          newVersionInfo?.desc
            ? (
                <View>
                  <Text style={styles.label}>{t('version_label_change_log')}</Text>
                  <View style={{ paddingLeft: 10, marginTop: 5 }}>
                    <Text selectable style={styles.desc}>{newVersionInfo.desc}</Text>
                  </View>
                </View>
              )
            : null
        }
        {
          history.length
            ? (
                <View style={styles.history}>
                  <Text style={styles.label}>{t('version_label_history')}</Text>
                  <View style={{ paddingLeft: 10, marginTop: 5 }}>
                    {history.map((item, index) => <VersionItem key={index} version={item.version} desc={item.desc} />)}
                  </View>
                </View>
              )
            : null
        }
      </ScrollView>
    </View>
  )
})

const currentVer = process.versions.app
const VersionModal = ({ componentId }: { componentId: string }) => {
  const theme = useTheme()
  const t = useI18n()
  const versionInfo = useVersionInfo()
  const ignoreVersion = useVersionInfoIgnoreVersionUpdated()
  const [title, setTitle] = useState(t('setting_version'))
  const [tip, setTip] = useState('')
  const [showIgnore, setShowIgnore] = useState(false)
  const [showRetry, setShowRetry] = useState(false)

  const hasNewVersion = !versionInfo.isLatest && !versionInfo.isUnknown && versionInfo.newVersion != null
  const ignored = hasNewVersion && ignoreVersion == String(versionInfo.newVersion!.versionCode)

  useEffect(() => {
    if (versionInfo.isUnknown || versionInfo.status == 'error') {
      setTitle(t('version_title_failed'))
      setTip(t('version_tip_failed'))
      setShowIgnore(false)
      setShowRetry(true)
    } else if (versionInfo.status == 'checking') {
      setTitle(t('version_title_checking'))
      setTip(t('version_tip_checking'))
      setShowIgnore(false)
      setShowRetry(false)
    } else if (versionInfo.isLatest) {
      setTitle(t('version_title_latest'))
      setTip(t('version_tip_latest'))
      setShowIgnore(false)
      setShowRetry(false)
    } else if (hasNewVersion) {
      setTitle(t('version_title_new'))
      setTip(t('version_tip_car_install'))
      setShowIgnore(true)
      setShowRetry(false)
    } else {
      setTitle(t('setting_version'))
      setTip(t('version_tip_not_checked'))
      setShowIgnore(false)
      setShowRetry(false)
    }
  }, [t, versionInfo, hasNewVersion])

  const handleClose = () => {
    hideModal(componentId)
  }
  const handleIgnore = () => {
    setIgnoreVersion(ignored ? null : String(versionInfo.newVersion!.versionCode))
  }
  const handleDisable = () => {
    updateSetting({ 'common.isDisableUpdateCheck': true })
    toast(t('version_tip_disabled'))
    hideModal(componentId)
  }
  const handleRetry = () => {
    void checkUpdate({ manual: true })
  }

  return (
    <ModalContent>
      <Content title={title} newVersionInfo={versionInfo.newVersion} />
      { tip.length ? <Text style={styles.tip} color={theme['c-primary-font']}>{tip}</Text> : null }
      <View style={styles.btns}>
        {
          showIgnore
            ? (
                <Button style={{ ...styles.btn, backgroundColor: theme['c-button-background'] }} onPress={handleIgnore}>
                  <Text color={theme['c-button-font']}>{t(ignored ? 'version_btn_ignore_cancel' : 'version_btn_ignore')}</Text>
                </Button>
              )
            : null
        }
        {
          hasNewVersion
            ? (
                <Button style={{ ...styles.btn, backgroundColor: theme['c-button-background'] }} onPress={handleDisable}>
                  <Text color={theme['c-button-font']}>{t('version_btn_disable_check')}</Text>
                </Button>
              )
            : null
        }
        {
          showRetry
            ? (
                <Button style={{ ...styles.btn, backgroundColor: theme['c-button-background'] }} onPress={handleRetry}>
                  <Text color={theme['c-button-font']}>{t('version_btn_failed')}</Text>
                </Button>
              )
            : null
        }
        <Button style={{ ...styles.btn, backgroundColor: theme['c-button-background'] }} onPress={handleClose}>
          <Text color={theme['c-button-font']}>{t('version_btn_close')}</Text>
        </Button>
      </View>
    </ModalContent>
  )
}

const styles = createStyle({
  main: {
    // flexGrow: 0,
    flexShrink: 1,
    marginTop: 15,
    marginLeft: 15,
    marginRight: 15,
    marginBottom: 20,
  },
  content: {
    flexGrow: 0,
  },
  title: {
    fontSize: 18,
    textAlign: 'center',
    marginBottom: 15,
  },
  history: {
    marginTop: 15,
  },
  versionItem: {
    marginBottom: 10,
  },
  label: {
    fontSize: 14,
    marginBottom: 2,
  },
  desc: {
    fontSize: 13,
    lineHeight: 18,
  },
  tip: {
    paddingLeft: 15,
    paddingRight: 15,
    paddingBottom: 10,
  },
  btns: {
    flexDirection: 'row',
    justifyContent: 'center',
    paddingBottom: 15,
    paddingLeft: 15,
    // paddingRight: 15,
  },
  btn: {
    flex: 1,
    paddingTop: 10,
    paddingBottom: 10,
    paddingLeft: 10,
    paddingRight: 10,
    alignItems: 'center',
    borderRadius: 4,
    marginRight: 15,
  },
})

export default VersionModal
