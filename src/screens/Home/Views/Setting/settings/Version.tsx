import { memo } from 'react'
import { StyleSheet, View } from 'react-native'

import Section from '../components/Section'
import SubTitle from '../components/SubTitle'
import Button from '../components/Button'
import CheckBoxItem from '../components/CheckBoxItem'

import { useI18n } from '@/lang'
import { useVersionInfo } from '@/store/version/hook'
import { useSettingValue } from '@/store/setting/hook'
import { updateSetting } from '@/core/common'
import { checkUpdateAndShow } from '@/core/version'
import Text from '@/components/common/Text'

const currentVer = process.versions.app
export default memo(() => {
  const t = useI18n()
  const versionInfo = useVersionInfo()
  const disableCheck = useSettingValue('common.isDisableUpdateCheck')

  const getStatusText = () => {
    if (versionInfo.isUnknown || versionInfo.status == 'error') return t('version_tip_failed')
    if (versionInfo.status == 'checking') return t('version_tip_checking')
    if (versionInfo.isLatest) return t('version_tip_latest')
    if (versionInfo.newVersion) return t('version_title_new')
    return t('version_tip_not_checked')
  }

  return (
    <Section title={t('setting_version')}>
      <SubTitle title={getStatusText()}>
        <View style={styles.desc}>
          <Text size={14}>{t('version_label_current_ver')}{currentVer}</Text>
          {
            versionInfo.newVersion
              ? <Text size={14}>{t('version_label_latest_ver')}{versionInfo.newVersion.version}</Text>
              : null
          }
          <Text size={14} style={styles.tip}>{t('setting_version_car_tip')}</Text>
        </View>
        <View style={styles.checkbox}>
          <CheckBoxItem
            check={!disableCheck}
            label={t('setting_version_auto_check')}
            onChange={(check: boolean) => { updateSetting({ 'common.isDisableUpdateCheck': !check }) }}
          />
        </View>
        <View style={styles.btn}>
          <Button onPress={() => { void checkUpdateAndShow() }}>{t('setting_version_check')}</Button>
        </View>
      </SubTitle>
    </Section>
  )
})

const styles = StyleSheet.create({
  desc: {
    marginBottom: 8,
  },
  tip: {
    marginTop: 4,
  },
  checkbox: {
    marginBottom: 8,
  },
  btn: {
    flexDirection: 'row',
  },
})
