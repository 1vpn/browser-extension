// Whether the user is probably in Russia, Iran or mainland China, where the
// free servers are often blocked. Two signs, either is enough: the language
// of the browser, and the time zone of the device, which a VPN does not
// change. Both are read on the device and sent nowhere.

const RESTRICTED_LANGUAGE_PREFIXES = ['ru', 'zh', 'fa']

// The names of the tz database, with the older names some systems still
// report. Hong Kong, Macau and Taiwan have zones of their own.
const RESTRICTED_TIME_ZONES = [
  // Russia
  'Europe/Kaliningrad',
  'Europe/Moscow',
  'Europe/Simferopol',
  'Europe/Kirov',
  'Europe/Volgograd',
  'Europe/Astrakhan',
  'Europe/Saratov',
  'Europe/Ulyanovsk',
  'Europe/Samara',
  'Asia/Yekaterinburg',
  'Asia/Omsk',
  'Asia/Novosibirsk',
  'Asia/Barnaul',
  'Asia/Tomsk',
  'Asia/Novokuznetsk',
  'Asia/Krasnoyarsk',
  'Asia/Irkutsk',
  'Asia/Chita',
  'Asia/Yakutsk',
  'Asia/Khandyga',
  'Asia/Vladivostok',
  'Asia/Ust-Nera',
  'Asia/Magadan',
  'Asia/Sakhalin',
  'Asia/Srednekolymsk',
  'Asia/Kamchatka',
  'Asia/Anadyr',
  'W-SU',
  // Iran
  'Asia/Tehran',
  'Iran',
  // Mainland China
  'Asia/Shanghai',
  'Asia/Urumqi',
  'Asia/Chongqing',
  'Asia/Chungking',
  'Asia/Harbin',
  'Asia/Kashgar',
  'PRC',
]

export const isRestrictedLanguage = (language) =>
  RESTRICTED_LANGUAGE_PREFIXES.some((prefix) =>
    (language || '').toLowerCase().startsWith(prefix)
  )

export const isRestrictedTimeZone = (timeZone) =>
  RESTRICTED_TIME_ZONES.includes(timeZone)

const currentTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch (error) {
    return undefined
  }
}

const isRestrictedRegion = () =>
  isRestrictedLanguage(chrome.i18n.getUILanguage()) ||
  isRestrictedTimeZone(currentTimeZone())

export default isRestrictedRegion
