import { useEffect, useState, useContext } from 'react'
import { PageContext } from 'context/PageContext'
import useLocalization from 'hooks/useLocalization'
import useChromeStorage from 'hooks/useChromeStorage'
import { Flex, Box } from 'theme-ui'
import freeLocations from 'utils/freeLocations'
import {
  connect,
  disconnect,
  checkConnection,
  syncProxyControl,
} from 'utils/manageProxy'
import { localeMessageKeys, mainUrl } from 'utils/constants'
import { fetchUserData } from 'utils/userData'
import MainPage from './MainPage'
import SettingsPage from './SettingsPage'
import SupportPage from './SupportPage'
import LocationsPage from './LocationsPage'
import UpgradePage from './UpgradePage'
import AndroidPage from './AndroidPage'

// Firefox for Android shows the popup over the whole width of the screen. On
// a computer the browser makes the popup as wide as its content, so there the
// width is fixed: a long text wraps instead of widening the popup.
const isAndroid = /Android/.test(navigator.userAgent)

const Popup = () => {
  const { currentPage, setCurrentPage } = useContext(PageContext)
  const messages = useLocalization(localeMessageKeys)

  const [isLoaded, setIsLoaded] = useState(false)

  const [sessionAuthToken] = useChromeStorage('sessionAuthToken', '')
  const [installDate] = useChromeStorage('installDate', 0)
  const [locations] = useChromeStorage('locations', freeLocations)
  const [isPremium] = useChromeStorage('isPremium', false)
  const [isConnected, setIsConnected] = useChromeStorage('isConnected', false)
  const [connectionStatus, setConnectionStatus] = useChromeStorage(
    'connectionStatus',
    ''
  )
  const [currentCityCode, setCurrentCityCode] = useChromeStorage(
    'currentLocation',
    ''
  )
  const [automaticLocation, setAutomaticLocation] = useChromeStorage(
    'automaticLocation',
    false
  )
  const [spoofGeolocation, setSpoofGeolocation] = useChromeStorage(
    'spoofGeolocation',
    false
  )
  const [disableWebRtc, setDisableWebRtc] = useChromeStorage(
    'disableWebRtc',
    false
  )
  const [bypassLocalNetwork, setBypassLocalNetwork] = useChromeStorage(
    'bypassLocalNetwork',
    false
  )
  const [primaryApiUnreachable] = useChromeStorage(
    'primaryApiUnreachable',
    false
  )
  const [proxyControlledByOtherExtension] = useChromeStorage(
    'proxyControlledByOtherExtension',
    false
  )
  const [activeUrl] = useChromeStorage('activeUrl', mainUrl)
  const [language, setLanguage] = useChromeStorage('language', '')

  useEffect(() => {
    fetchUserData()

    chrome.storage.local.get(['currentLocation', 'isConnected'], (storage) => {
      // The stored state can be old: check a live connection again, and drop
      // the state of a connect that never finished. Another extension may
      // have taken the proxy since, which the connection check cannot tell.
      if (storage.isConnected) {
        syncProxyControl()
        checkConnection()
      } else {
        chrome.storage.local.remove('connectionStatus')
      }

      if (!storage.currentLocation) {
        const firstLocation = Object.values(locations)[0]
        if (firstLocation) {
          setCurrentCityCode(firstLocation.cityCode)
        }
      }
      setIsLoaded(true)
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const handleConnectionToggle = () => {
    if (isConnected || connectionStatus === 'connecting') {
      setIsConnected(false)
      disconnect()
    } else {
      connect()
    }
  }

  // Closing the conflict notice leaves the proxy with the other extension, so
  // the VPN goes off instead of staying on "Connected".
  const handleProxyConflictDismiss = () => {
    setIsConnected(false)
    disconnect()
  }

  const handleLocationToggle = (location) => {
    setConnectionStatus('connecting')
    setCurrentPage('main')
    setAutomaticLocation(false)
    setCurrentCityCode(location.cityCode)
    connect()
  }

  const handleAutomaticToggle = () => {
    setConnectionStatus('connecting')
    setCurrentPage('main')
    setAutomaticLocation(true)
    connect({ repick: true })
  }

  const renderCurrentPage = () => {
    // Premium accounts never see the upgrade page, even if it was chosen
    // before their user data finished loading.
    const page = isPremium && currentPage === 'upgrade' ? 'main' : currentPage

    switch (page) {
      case 'locations':
        return (
          <LocationsPage
            activeUrl={activeUrl}
            locations={isPremium ? locations : freeLocations}
            currentCityCode={currentCityCode}
            automaticLocation={automaticLocation}
            handleLocationToggle={handleLocationToggle}
            handleAutomaticToggle={handleAutomaticToggle}
            messages={messages}
            isPremium={isPremium}
          />
        )
      case 'settings':
        return (
          <SettingsPage
            spoofGeolocation={spoofGeolocation}
            setSpoofGeolocation={setSpoofGeolocation}
            disableWebRtc={disableWebRtc}
            setDisableWebRtc={setDisableWebRtc}
            bypassLocalNetwork={bypassLocalNetwork}
            setBypassLocalNetwork={setBypassLocalNetwork}
            language={language}
            setLanguage={setLanguage}
            messages={messages}
          />
        )
      case 'upgrade':
        return <UpgradePage activeUrl={activeUrl} messages={messages} />
      case 'support':
        return <SupportPage activeUrl={activeUrl} messages={messages} />
      case 'android':
        return <AndroidPage messages={messages} />
      case 'main':
      default:
        return (
          <MainPage
            activeUrl={activeUrl}
            isPremium={isPremium}
            isConnected={isConnected}
            connectionStatus={connectionStatus}
            currentCityCode={currentCityCode}
            automaticLocation={automaticLocation}
            locations={isPremium ? locations : freeLocations}
            handleConnectionToggle={handleConnectionToggle}
            installDate={installDate}
            messages={messages}
            primaryApiUnreachable={primaryApiUnreachable}
            proxyControlledByOtherExtension={proxyControlledByOtherExtension}
            handleProxyConflictDismiss={handleProxyConflictDismiss}
            sessionAuthToken={sessionAuthToken}
          />
        )
    }
  }

  // The texts of a chosen language are read from a file, which takes a moment.
  if (!isLoaded || !Object.keys(messages).length) {
    return <Box sx={{ width: 0, height: 0 }} />
  }

  return (
    <Flex
      sx={{
        width: isAndroid ? '100%' : '375px',
        minWidth: '375px',
        flexDirection: 'column',
        backgroundColor: 'white',
      }}
    >
      {renderCurrentPage()}
    </Flex>
  )
}

export default Popup
