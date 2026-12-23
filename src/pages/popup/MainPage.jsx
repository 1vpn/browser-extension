import { useContext, useState, useEffect } from 'react'
import { PageContext } from 'context/PageContext'
import { Box, Flex, Button, Link, Text } from 'theme-ui'
import flags from 'utils/flags'
import { TWENTY_FOUR_HOURS } from 'utils/constants'
import Logo from 'assets/logo.svg'
import MenuIcon from 'assets/menu.svg'
import Star from 'assets/star.svg'
import ChevronRight from 'assets/chevronRight.svg'
import { mirrorInRtl } from 'utils/direction'
import PageHeader from './PageHeader'
import Menu from './Menu'
import RatingModal from './RatingModal'
import BlockedServersWarningModal from './BlockedServersWarningModal'
import ProxyConflictModal from './ProxyConflictModal'
import AutomaticIcon from './AutomaticIcon'

const MainPage = ({
  activeUrl,
  isPremium,
  isConnected,
  connectionStatus,
  currentCityCode,
  automaticLocation,
  locations,
  handleConnectionToggle,
  messages,
  primaryApiUnreachable,
  proxyControlledByOtherExtension,
  handleProxyConflictDismiss,
  installDate,
  sessionAuthToken,
}) => {
  const { setCurrentPage } = useContext(PageContext)
  // The toggle has four states. A failed check keeps the proxy on and shows red.
  const status =
    connectionStatus === 'connecting'
      ? 'connecting'
      : !isConnected
      ? 'disconnected'
      : connectionStatus === 'failed'
      ? 'failed'
      : 'connected'
  const isOn = status !== 'disconnected'
  const statusLabel = {
    disconnected: messages.disconnected,
    connecting: messages.connecting,
    connected: messages.connected,
    failed: messages.connectionFailed,
  }[status]
  const currentLocation = currentCityCode && locations[currentCityCode]
  const showAutomatic = automaticLocation && !(isConnected && currentLocation)
  const [isRatingModalOpen, setIsRatingModalOpen] = useState(false)
  const [isMenuOpen, setIsMenuOpen] = useState(false)

  useEffect(() => {
    if (!installDate) return
    chrome.storage.local.get(['rated', 'ratingPromptShown'], (storage) => {
      if (
        !storage.rated &&
        !storage.ratingPromptShown &&
        Date.now() - installDate > TWENTY_FOUR_HOURS
      ) {
        setIsRatingModalOpen(true)
      }
    })
  }, [installDate])

  // Switching a working connection off brings up the same question, every
  // time until it is answered.
  const handleToggleClick = () => {
    handleConnectionToggle()
    if (status !== 'connected') return
    chrome.storage.local.get(['rated', 'ratingPromptShown'], (storage) => {
      if (!storage.rated && !storage.ratingPromptShown) {
        setIsRatingModalOpen(true)
      }
    })
  }

  // Only Yes or No is an answer: a click next to the question closes it for
  // now, and it comes back.
  const closeRatingModal = () => setIsRatingModalOpen(false)

  return (
    <Flex
      sx={{
        flexDirection: 'column',
        color: 'black',
        overflow: 'hidden',
      }}
    >
      <RatingModal
        isOpen={isRatingModalOpen}
        onClose={closeRatingModal}
        onRate={closeRatingModal}
        messages={messages}
      />
      {!isPremium && (
        <BlockedServersWarningModal
          isConnected={isConnected}
          messages={messages}
        />
      )}
      <ProxyConflictModal
        isOpen={proxyControlledByOtherExtension}
        onClose={handleProxyConflictDismiss}
        messages={messages}
      />
      <PageHeader
        left={
          <Link
            href={`https://${activeUrl}`}
            target="_blank"
            sx={{
              all: 'unset',
              cursor: 'pointer',
              height: '28px',
              display: 'block',
            }}
          >
            <Box
              as={Logo}
              sx={{
                height: '28px',
                width: 'auto',
              }}
            />
          </Link>
        }
        rightIcon={MenuIcon}
        rightButtonId="optionsPageButton"
        rightButtonLabel={messages.menu}
        onRightClick={() => setIsMenuOpen(true)}
      />
      <Menu
        isOpen={isMenuOpen}
        onClose={() => setIsMenuOpen(false)}
        activeUrl={activeUrl}
        sessionAuthToken={sessionAuthToken}
        isPremium={isPremium}
        messages={messages}
      />
      <Flex
        sx={{
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'column',
          pt: '60px',
          pb: '48px',
        }}
      >
        <Flex
          sx={{
            height: '90px',
            width: '175px',
            justifyContent: 'center',
          }}
        >
          <Button
            id="proxyToggle"
            onClick={handleToggleClick}
            title={statusLabel}
            sx={{
              appearance: 'none',
              cursor: 'pointer',
              p: '8px 10px',
              height: '100%',
              width: '100%',
              borderRadius: '70px',
              backgroundColor:
                status === 'connected'
                  ? 'blue'
                  : status === 'failed'
                  ? 'red'
                  : 'toggleGrey',
              transition: 'all 0.2s ease-in-out',
            }}
          >
            <Box
              sx={{
                height: '70px',
                width: '70px',
                backgroundColor: '#fff',
                borderRadius: '100%',
                transform: `translateX(${isOn ? '85px' : '0px'})`,
                '[dir="rtl"] &': {
                  transform: `translateX(${isOn ? '-85px' : '0px'})`,
                },
                transition: 'all 0.2s ease-in-out',
              }}
            />
          </Button>
        </Flex>
        <Box
          sx={{
            mt: '16px',
            fontSize: '18px',
          }}
        >
          {statusLabel}
        </Box>
      </Flex>
      <Flex
        sx={{
          flexDirection: 'column',
          px: '22px',
          pb: '24px',
        }}
      >
        <Button
          id="locationsPageButton"
          onClick={() => setCurrentPage('locations')}
          title={messages.goToLocationsPage}
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            cursor: 'pointer',
            p: '16px 18px',
            width: '100%',
            borderRadius: '8px',
            fontSize: '16px',
            color: 'black',
            backgroundColor: 'white',
            border: '1px solid',
            borderColor: 'darkBorderGrey',
            transition: 'all 0.2s ease-in-out',
            ':hover': {
              backgroundColor: 'borderGrey50',
            },
          }}
        >
          {(showAutomatic || currentLocation) && (
            <>
              {showAutomatic ? (
                <AutomaticIcon size="30px" />
              ) : (
                <Box
                  as={flags[currentCityCode]}
                  sx={{
                    height: '30px',
                    width: '30px',
                    borderRadius: '6px',
                    backgroundColor: 'toggleGrey',
                  }}
                />
              )}
              <Flex
                sx={{
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  flex: 1,
                  marginInlineStart: '18px',
                }}
              >
                <Text sx={{ fontSize: '14px', fontWeight: 400 }}>
                  {showAutomatic
                    ? messages.automatic
                    : automaticLocation
                    ? `${messages.automatic} · ${
                        messages[currentLocation.cityCode]
                      }`
                    : messages[currentLocation.cityCode]}
                </Text>
                <Text sx={{ fontSize: '13px', color: 'grey', fontWeight: 300 }}>
                  {showAutomatic
                    ? messages.fastestAvailable
                    : messages[currentLocation.countryCode]}
                </Text>
              </Flex>
            </>
          )}
          <Box
            as={ChevronRight}
            sx={{
              color: 'grey',
              height: '24px',
              width: '24px',
              ...mirrorInRtl,
            }}
          />
        </Button>

        {!isPremium && (
          <>
            <Button
              id="upgradeLink"
              onClick={() =>
                window.open(`https://${activeUrl}/select_plan`, '_blank')
              }
              title={messages.upgradeToPremium}
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                cursor: 'pointer',
                p: '16px 18px',
                width: '100%',
                borderRadius: '8px',
                fontSize: '16px',
                color: 'white',
                backgroundColor: 'blue',
                transition: 'all 0.2s ease-in-out',
                mt: '16px',
                textDecoration: 'none',
                ':hover': {
                  backgroundColor: 'darkBlue',
                },
              }}
            >
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  height: '32px',
                  width: '32px',
                  borderRadius: '6px',
                  backgroundColor: 'white20',
                  overflow: 'visible',
                }}
              >
                <Box
                  as={Star}
                  sx={{
                    overflow: 'visible',
                    height: '18px',
                    width: '18px',
                  }}
                />
              </Box>
              <Flex
                sx={{
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  flex: 1,
                  marginInlineStart: '18px',
                }}
              >
                <Text sx={{ fontSize: '14px', fontWeight: 400 }}>
                  {messages.upgradeToPremium}
                </Text>
                <Text sx={{ fontSize: '13px', fontWeight: 300 }}>
                  {messages.moreLocationsAndFasterSpeeds}
                </Text>
              </Flex>
              <Box
                as={ChevronRight}
                sx={{
                  color: 'white',
                  ...mirrorInRtl,
                }}
              />
            </Button>
          </>
        )}
        {primaryApiUnreachable && (
          <Box
            sx={{
              fontSize: '12px',
              textAlign: 'center',
              mt: '16px',
              p: '16px 18px',
              borderRadius: '8px',
              backgroundColor: 'white',
              border: '1px solid',
              borderColor: 'darkBorderGrey',
              color: 'grey',
              fontWeight: 300,
            }}
          >
            <Text as="span" sx={{ display: 'inline' }}>
              {messages.primaryApiBlockedPart1}
            </Text>
            <Link
              href={`https://${activeUrl}`}
              target="_blank"
              sx={{
                fontSize: 'inherit',
                color: 'blue',
                textDecoration: 'none',
                ':hover': { textDecoration: 'underline' },
              }}
            >
              {activeUrl}
            </Link>
            <Text as="span" sx={{ display: 'inline' }}>
              {messages.primaryApiBlockedPart2}
            </Text>
          </Box>
        )}
      </Flex>
    </Flex>
  )
}

export default MainPage
