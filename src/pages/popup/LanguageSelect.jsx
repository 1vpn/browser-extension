import { Box } from 'theme-ui'
import { languages, currentLanguage } from 'utils/languages'
import ChevronDown from 'assets/chevronDown.svg'

// The small dropdown for the language of the popup. It starts on the language
// of the browser, or on English when the popup is not translated into that.
// The texts change at once when another one is picked.
const LanguageSelect = ({ language, setLanguage, messages }) => {
  return (
    <Box sx={{ position: 'relative', minWidth: 0, maxWidth: '180px' }}>
      <Box
        as="select"
        id="languageSelect"
        aria-label={messages.language}
        title={messages.language}
        value={currentLanguage(language)}
        onChange={(event) => setLanguage(event.target.value)}
        sx={{
          display: 'block',
          maxWidth: '100%',
          appearance: 'none',
          p: '5px 8px',
          paddingInlineEnd: '24px',
          fontFamily: 'inherit',
          fontSize: '12px',
          fontWeight: 300,
          color: 'grey',
          bg: 'white',
          border: '1px solid',
          borderColor: 'darkBorderGrey',
          borderRadius: '6px',
          textOverflow: 'ellipsis',
          cursor: 'pointer',
          transition: 'border-color 0.2s ease-in-out',
          ':hover': {
            borderColor: 'blue',
          },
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
      <Box
        as={ChevronDown}
        sx={{
          position: 'absolute',
          top: '4px',
          insetInlineEnd: '9px',
          height: '18px',
          width: '18px',
          pointerEvents: 'none',
        }}
      />
    </Box>
  )
}

export default LanguageSelect
