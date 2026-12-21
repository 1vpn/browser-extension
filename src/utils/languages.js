// The languages the popup can be shown in: the name of the folder in
// _locales, and the name the language has for itself. Spanish and Portuguese
// are offered once each, without their es_419 and pt_BR variants.
export const languages = {
  en: 'English',
  ar: 'العربية',
  az: 'Azərbaycan',
  de: 'Deutsch',
  es: 'Español',
  fa: 'فارسی',
  fr: 'Français',
  id: 'Indonesian',
  it: 'Italiano',
  ja: '日本語',
  ko: '한국어',
  my: 'မြန်မာ',
  pl: 'Polski',
  pt_PT: 'Português',
  ru: 'Русский',
  th: 'ไทย',
  tr: 'Türkçe',
  uk: 'Українська',
  vi: 'Tiếng Việt',
  zh_CN: '简体中文',
  zh_TW: '繁體中文',
}

const codes = Object.keys(languages)

// The language of the browser when it is one of the languages above,
// otherwise English.
const browserLanguage = () => {
  const tag = (chrome.i18n.getUILanguage() || '')
    .replace(/-/g, '_')
    .toLowerCase()
  const base = tag.split('_')[0]

  return (
    codes.find((code) => code.toLowerCase() === tag) ||
    // Chinese as written in Hong Kong and Macao is the traditional one.
    (/^zh_(hk|mo|hant)/.test(tag) && 'zh_TW') ||
    codes.find((code) => code === base) ||
    codes.find((code) => code.startsWith(`${base}_`)) ||
    'en'
  )
}

// The language of the popup: the one picked in the options, or else the one
// of the browser.
export const currentLanguage = (chosen) =>
  languages[chosen] ? chosen : browserLanguage()

// The texts for `keys`: in `language` when it is one of the languages above,
// otherwise in the language of the browser, as chrome.i18n gives them.
export const loadMessages = async (keys, language) => {
  const messages = keys.reduce((texts, key) => {
    texts[key] = chrome.i18n.getMessage(key)
    return texts
  }, {})

  if (!languages[language]) return messages

  try {
    const response = await fetch(
      chrome.runtime.getURL(`_locales/${language}/messages.json`)
    )
    const translated = await response.json()

    keys.forEach((key) => {
      if (translated[key]?.message) messages[key] = translated[key].message
    })
  } catch (error) {
    // The texts stay in the language of the browser.
  }

  return messages
}
