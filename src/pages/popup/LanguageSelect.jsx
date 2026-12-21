import { Box } from 'theme-ui'
import { languages, currentLanguage } from 'utils/languages'

// The small dropdown for the language of the popup. It starts on the language
// of the browser, or on English when the popup is not translated into that.
// The texts change at once when another one is picked.
const LanguageSelect = ({ language, setLanguage, messages }) => {
  return (
    <Box
      as="select"
      id="languageSelect"
      aria-label={messages.language}
      title={messages.language}
      value={currentLanguage(language)}
      onChange={(event) => setLanguage(event.target.value)}
      sx={{
        minWidth: 0,
        maxWidth: '180px',
        p: '4px 6px',
        fontFamily: 'inherit',
        fontSize: '12px',
        fontWeight: 300,
        color: 'grey',
        bg: 'white',
        border: '1px solid',
        borderColor: 'borderGrey',
        borderRadius: '6px',
        textOverflow: 'ellipsis',
        cursor: 'pointer',
        transition: 'border-color 0.2s ease-in-out',
        ':hover': {
          borderColor: 'blue',
        },
        // In place of the thick ring the browser draws around a focused field.
        ':focus': {
          outline: 'none',
          borderColor: 'blue',
        },
      }}
    >
      {Object.entries(languages).map(([code, name]) => (
        <option key={code} value={code}>
          {name}
        </option>
      ))}
    </Box>
  )
}

export default LanguageSelect
