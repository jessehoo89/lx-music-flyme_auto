import { getVersionInfo } from '@/utils/version'
import versionActions from '@/store/version/action'
import versionState, { type InitState } from '@/store/version/state'
import { getIgnoreVersion, saveIgnoreVersion } from '@/utils/data'
import { showVersionModal } from '@/navigation'
import { Navigation } from 'react-native-navigation'
import { versionCode } from '../../package.json'
import settingState from '@/store/setting/state'

export const showModal = () => {
  if (versionState.showModal) return
  versionActions.setVisibleModal(true)
  showVersionModal()
}

export const hideModal = (componentId: string) => {
  if (!versionState.showModal) return
  versionActions.setVisibleModal(false)
  void Navigation.dismissOverlay(componentId)
}

export const checkUpdate = async({ manual = false }: { manual?: boolean } = {}) => {
  if (!manual && settingState.setting['common.isDisableUpdateCheck']) return
  versionActions.setVersionInfo({ status: 'checking' })
  let versionInfo: InitState['versionInfo'] = { ...versionState.versionInfo }
  try {
    const { version, versionCode: newVersionCode, desc, history } = await getVersionInfo()
    versionInfo.newVersion = {
      version,
      versionCode: newVersionCode,
      desc,
      history,
    }
  } catch (err) {
    versionInfo.newVersion = null
  }

  if (versionInfo.newVersion == null) {
    versionInfo.isUnknown = true
    versionInfo.status = 'error'
  } else {
    versionInfo.status = 'idle'
    versionInfo.isUnknown = false
    versionInfo.isLatest = versionInfo.newVersion.versionCode! <= versionCode
  }

  versionActions.setVersionInfo(versionInfo)

  if (!versionInfo.isLatest && !versionInfo.isUnknown) {
    const ignoreVersion = await getIgnoreVersion()
    if (manual || String(versionInfo.newVersion!.versionCode) != ignoreVersion) showModal()
  }
}

export const checkUpdateAndShow = async() => {
  await checkUpdate({ manual: true })
  showModal()
}

export const setIgnoreVersion = (version: InitState['ignoreVersion']) => {
  versionActions.setIgnoreVersion(version)
  saveIgnoreVersion(version)
}
