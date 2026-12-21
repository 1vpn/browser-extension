const RTL_LANGUAGE_PREFIXES = ['ar', 'fa']

export const isRtlLanguage = (language = '') =>
  RTL_LANGUAGE_PREFIXES.some((prefix) => language.startsWith(prefix))

// Point the document at the language of its texts: the chosen one (the name
// of its folder in _locales) or else the browser UI language, which
// chrome.i18n uses.
export const applyDocumentDirection = (chosenLanguage) => {
  const language = chosenLanguage
    ? chosenLanguage.replace('_', '-')
    : chrome.i18n.getUILanguage() || 'en'
  document.documentElement.lang = language
  document.documentElement.dir = isRtlLanguage(language) ? 'rtl' : 'ltr'
}

// Spread into sx for icons that point in the reading direction.
export const mirrorInRtl = {
  '[dir="rtl"] &': { transform: 'scaleX(-1)' },
}
