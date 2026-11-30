import { httpGet } from '@/utils/request'

// 车机版只读取本仓库的版本清单，后端为静态文件，不依赖上游
const address = [
  'https://cdn.jsdelivr.net/gh/jessehoo89/lx-music-flyme_auto@main/publish/car-version.json',
  'https://fastly.jsdelivr.net/gh/jessehoo89/lx-music-flyme_auto@main/publish/car-version.json',
  'https://raw.githubusercontent.com/jessehoo89/lx-music-flyme_auto/main/publish/car-version.json',
]

const request = async(url, retryNum = 0) => {
  return new Promise((resolve, reject) => {
    httpGet(url, {
      timeout: 8000,
    }, (err, resp, body) => {
      if (err || resp.statusCode != 200) {
        ++retryNum >= 2
          ? reject(err || new Error(resp.statusMessage || resp.statusCode))
          : request(url, retryNum).then(resolve).catch(reject)
      } else resolve(body)
    })
  })
}

const getDirectInfo = async(url) => {
  return request(url).then(info => {
    if (info.version == null || !Number.isInteger(info.versionCode)) throw new Error('failed')
    return info
  })
}

export const getVersionInfo = async(index = 0) => {
  return getDirectInfo(address[index]).catch(async(err) => {
    index++
    if (index >= address.length) throw err
    return getVersionInfo(index)
  })
}
