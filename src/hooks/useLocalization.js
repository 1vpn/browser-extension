import { useState, useEffect } from 'react'
import { applyDocumentDirection } from 'utils/direction'
import { currentLanguage, loadMessages } from 'utils/languages'

// The texts for `messageKeys`, in the language picked in the options or else
// in the language of the browser. Empty until they are loaded.
const useLocalization = (messageKeys) => {
  const [localizedText, setLocalizedText] = useState({})

  useEffect(() => {
    let lastLoad = 0

    const load = async () => {
      const thisLoad = (lastLoad += 1)

      const stored = await chrome.storage.local.get(['language'])
      const language = currentLanguage(stored.language)
      const messages = await loadMessages(messageKeys, language)
      // A newer choice has taken over, or the page is gone.
      if (thisLoad !== lastLoad) return

      applyDocumentDirection(language)
      setLocalizedText(messages)
    }

    const handleChange = (changes) => {
      if (changes.language) load()
    }

    load()
    chrome.storage.onChanged.addListener(handleChange)

    return () => {
      lastLoad = -1
      chrome.storage.onChanged.removeListener(handleChange)
    }
  }, [messageKeys])

  return localizedText
}

export default useLocalization
