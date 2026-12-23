import { useContext, useEffect, useState } from 'react'
import { keyframes } from '@emotion/react'
import { Box, Flex, Text } from 'theme-ui'
import logout from 'utils/logout'
import { PageContext } from 'context/PageContext'
import PageHeader from './PageHeader'
import MenuItem from './MenuItem'
import LanguageSelect from './LanguageSelect'
import Close from 'assets/close.svg'
import User from 'assets/user.svg'
import Star from 'assets/star.svg'
import LogIn from 'assets/logIn.svg'
import UserPlus from 'assets/userPlus.svg'
import Settings from 'assets/settings.svg'
import Smartphone from 'assets/smartphone.svg'
import LifeBuoy from 'assets/lifeBuoy.svg'
import LogOut from 'assets/logOut.svg'

// The menu of the main page. As in the app, it is a sheet that drops down
// from the top edge over the whole width, as tall as its rows, and the page
// behind it is dimmed. The close button, a click on the dimmed page, a click
// on a row or Escape closes it, and it slides back up.

// The motion and the dimming of the app's menu.
const DURATION = 300
const EASE_OUT = 'cubic-bezier(0.215, 0.61, 0.355, 1)'
const SCRIM = 'rgba(9, 17, 29, 0.48)'

const slideDown = keyframes({
  from: { transform: 'translateY(-100%)' },
  to: { transform: 'translateY(0)' },
})
const slideUp = keyframes({
  from: { transform: 'translateY(0)' },
  to: { transform: 'translateY(-100%)' },
})
const fadeIn = keyframes({ from: { opacity: 0 }, to: { opacity: 1 } })
const fadeOut = keyframes({ from: { opacity: 1 }, to: { opacity: 0 } })

const Menu = ({
  isOpen,
  onClose,
  activeUrl,
  sessionAuthToken,
  isPremium,
  language,
  setLanguage,
  messages,
}) => {
  const { setCurrentPage } = useContext(PageContext)
  // It stays on the page while it slides back up.
  const [isLeaving, setIsLeaving] = useState(false)
  const [wasOpen, setWasOpen] = useState(isOpen)

  if (isOpen !== wasOpen) {
    setWasOpen(isOpen)
    setIsLeaving(!isOpen)
  }

  useEffect(() => {
    if (!isLeaving) return

    const timer = setTimeout(() => setIsLeaving(false), DURATION)

    return () => clearTimeout(timer)
  }, [isLeaving])

  useEffect(() => {
    if (!isOpen) return

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose()
    }

    document.addEventListener('keydown', handleKeyDown)

    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen && !isLeaving) return null

  const motion = (enter, leave) => ({
    animation: `${isOpen ? enter : leave} ${DURATION}ms ${EASE_OUT} both`,
    '@media (prefers-reduced-motion: reduce)': {
      animationDuration: '1ms',
    },
  })

  return (
    <>
      <Box
        id="optionsMenuScrim"
        onClick={onClose}
        sx={{
          position: 'fixed',
          top: 0,
          left: 0,
          height: '100vh',
          width: '100vw',
          zIndex: 900,
          bg: SCRIM,
          cursor: 'pointer',
          pointerEvents: isOpen ? 'auto' : 'none',
          ...motion(fadeIn, fadeOut),
        }}
      />
      <Box
        id="optionsMenu"
        sx={{
          position: 'absolute',
          top: 0,
          left: 0,
          zIndex: 901,
          width: '100%',
          bg: 'white',
          borderRadius: '0 0 12px 12px',
          overflow: 'hidden',
          pointerEvents: isOpen ? 'auto' : 'none',
          ...motion(slideDown, slideUp),
        }}
      >
        <PageHeader
          left={<Text sx={{ fontSize: '20px' }}>{messages.menu}</Text>}
          rightIcon={Close}
          rightButtonId="optionsMenuClose"
          onRightClick={onClose}
        />
        <Flex role="menu" sx={{ flexDirection: 'column', py: '8px' }}>
          {isPremium ? (
            <MenuItem
              id="accountButton"
              icon={User}
              title={messages.account}
              href={`https://${activeUrl}/account`}
              onClick={onClose}
            />
          ) : (
            <MenuItem
              id="upgradeButton"
              icon={Star}
              highlighted
              title={messages.upgrade}
              href={
                `https://${activeUrl}` +
                `/referral_redirect?from=options_page&url=${encodeURIComponent(
                  `https://${activeUrl}/select_plan/`
                )}`
              }
              onClick={onClose}
            />
          )}
          {!sessionAuthToken && (
            <MenuItem
              id="loginButton"
              icon={LogIn}
              mirrorIcon
              title={messages.login}
              href={`https://${activeUrl}/login/`}
              onClick={onClose}
            />
          )}
          {!sessionAuthToken && (
            <MenuItem
              id="signUpButton"
              icon={UserPlus}
              title={messages.signUp}
              href={`https://${activeUrl}/signup/`}
              onClick={onClose}
            />
          )}
          <MenuItem
            id="settingsPageButton"
            icon={Settings}
            title={messages.settings}
            onClick={() => {
              onClose()
              setCurrentPage('settings')
            }}
          />
          <MenuItem
            id="tryAndroidApp"
            icon={Smartphone}
            title={messages.androidApp}
            onClick={() => {
              onClose()
              setCurrentPage('android')
            }}
          />
          <MenuItem
            id="supportPageButton"
            icon={LifeBuoy}
            title={messages.support}
            onClick={() => {
              onClose()
              setCurrentPage('support')
            }}
          />
          {sessionAuthToken && (
            <MenuItem
              id="logoutButton"
              icon={LogOut}
              mirrorIcon
              title={messages.logout}
              onClick={() => {
                onClose()
                logout()
              }}
            />
          )}
        </Flex>
        <Flex
          sx={{
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '16px',
            p: '18px 22px',
            borderTop: '1px solid',
            borderColor: 'borderGrey',
          }}
        >
          <LanguageSelect
            language={language}
            setLanguage={setLanguage}
            messages={messages}
          />
          <Text
            sx={{
              fontSize: '12px',
              color: 'grey',
              fontWeight: 300,
              flexShrink: 0,
            }}
          >
            v{chrome.runtime.getManifest().version}
          </Text>
        </Flex>
      </Box>
    </>
  )
}

export default Menu
