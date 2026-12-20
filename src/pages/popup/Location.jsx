import { Flex, Box } from 'theme-ui'
import Check from 'assets/check.svg'
import Lock from 'assets/lock.svg'

const Location = ({
  activeUrl,
  title,
  subTitle,
  id,
  checked,
  link,
  icon,
  leading,
  onSelect,
  isPremium,
  location,
  handleLocationToggle,
  setRatingPromptLocation,
}) => {
  const handleClick = async () => {
    if (link) {
      window.open(link, '_blank')
      return
    }

    if (onSelect) {
      onSelect()
      return
    }

    if (!location) return

    if (location.isPremium) {
      chrome.tabs.create({
        url: `https://${activeUrl}/select_plan`,
      })
    } else if (location.ratingPrompt) {
      chrome.storage.local.get(['rated', 'ratingPromptShown'], (result) => {
        if (result.rated || result.ratingPromptShown) {
          handleLocationToggle(location)
        } else {
          chrome.storage.local.set({ ratingPromptShown: true })
          setRatingPromptLocation(location)
        }
      })
    } else {
      handleLocationToggle(location)
    }
  }

  return (
    <Flex
      id={id}
      onClick={handleClick}
      sx={{
        justifyContent: 'space-between',
        alignItems: 'center',
        cursor: 'pointer',
        p: '16px 20px',
        gap: '18px',
        border: '1px solid',
        borderColor: checked ? 'blue' : 'borderGrey',
        borderRadius: '8px',
        bg: checked ? 'selectedBlue' : 'white',
        transition: 'all 0.2s ease-in-out',
        ':hover': {
          bg: checked ? 'selectedBlue' : 'borderGrey50',
        },
      }}
    >
      <Flex
        sx={{
          alignItems: 'center',
          gap: '18px',
          flex: 1,
          minWidth: 0,
        }}
      >
        {leading}
        {icon && (
          <Box
            as={icon}
            sx={{
              height: '32px',
              width: '32px',
              borderRadius: '6px',
              backgroundColor: 'toggleGrey',
              flexShrink: 0,
            }}
          />
        )}
        <Box
          title={title}
          sx={{
            flex: 1,
            minWidth: 0,
          }}
        >
          <Box sx={{ fontSize: '14px', color: isPremium ? 'grey' : 'black' }}>
            {title}
          </Box>
          <Box
            sx={{
              fontSize: '13px',
              color: 'grey',
              fontWeight: 300,
            }}
          >
            {subTitle}
          </Box>
        </Box>
      </Flex>
      {checked ? (
        <Box
          as={Check}
          sx={{
            height: '24px',
            width: '24px',
            color: 'blue',
            flexShrink: 0,
          }}
        />
      ) : isPremium ? (
        <Box
          as={Lock}
          sx={{
            height: '24px',
            width: '24px',
            color: 'grey',
            flexShrink: 0,
          }}
        />
      ) : null}
    </Flex>
  )
}

export default Location
