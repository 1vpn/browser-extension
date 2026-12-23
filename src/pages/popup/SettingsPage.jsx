import { useContext } from 'react'
import { Flex, Box, Text } from 'theme-ui'
import { isFirefox } from 'utils/constants'
import { connect } from 'utils/manageProxy'
import { PageContext } from 'context/PageContext'
import PageHeader from './PageHeader'
import Option from './Option'
import LanguageSelect from './LanguageSelect'
import Arrow from 'assets/arrow.svg'

const SettingsPage = ({
  spoofGeolocation,
  setSpoofGeolocation,
  disableWebRtc,
  setDisableWebRtc,
  bypassLocalNetwork,
  setBypassLocalNetwork,
  language,
  setLanguage,
  messages,
}) => {
  const { goBackPage } = useContext(PageContext)

  const handleSpoofGeolocationToggle = () => {
    chrome.storage.local.set({
      spoofGeolocation: !spoofGeolocation,
    })

    setSpoofGeolocation(!spoofGeolocation)
  }

  const handleDisableWebRtcToggle = () => {
    const disableWebRtcValue = isFirefox
      ? 'proxy_only'
      : 'disable_non_proxied_udp'

    chrome.privacy.network.webRTCIPHandlingPolicy.set({
      value: disableWebRtc ? 'default' : disableWebRtcValue,
    })

    chrome.storage.local.set({
      disableWebRtc: !disableWebRtc,
    })

    setDisableWebRtc(!disableWebRtc)
  }

  const handleBypassLocalNetworkToggle = async () => {
    setBypassLocalNetwork(!bypassLocalNetwork)

    await chrome.storage.local.set({
      bypassLocalNetwork: !bypassLocalNetwork,
    })

    // Chrome has the setting written into its PAC script, so a connection
    // that is up gets the script again.
    const { isConnected } = await chrome.storage.local.get(['isConnected'])
    if (isConnected && !isFirefox) connect({ refresh: true })
  }

  return (
    <>
      <PageHeader
        left={<Text sx={{ fontSize: '20px' }}>{messages.settings}</Text>}
        rightIcon={Arrow}
        onRightClick={goBackPage}
      />
      <Flex
        sx={{
          flexDirection: 'column',
          flex: 1,
          gap: '16px',
          p: '16px 22px',
        }}
      >
        <Option
          title={messages.spoofGeolocation}
          subTitle={messages.spoofGeolocationSubTitle}
          id="spoofGeolocationToggle"
          checked={spoofGeolocation}
          onToggle={() => handleSpoofGeolocationToggle()}
        />
        <Option
          title={messages.disableWebRtc}
          subTitle={messages.disableWebRtcSubTitle}
          id="disableWebRtcToggle"
          checked={disableWebRtc}
          onToggle={() => handleDisableWebRtcToggle()}
        />
        <Option
          title={messages.bypassLocalNetwork}
          subTitle={messages.bypassLocalNetworkSubTitle}
          id="bypassLocalNetworkToggle"
          checked={bypassLocalNetwork}
          onToggle={() => handleBypassLocalNetworkToggle()}
        />
        <Flex
          sx={{
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '18px',
            p: '16px 20px',
            border: '1px solid',
            borderColor: 'borderGrey',
            borderRadius: '8px',
            bg: 'white',
          }}
        >
          <Box sx={{ fontSize: '14px', flexShrink: 0 }}>
            {messages.language}
          </Box>
          <LanguageSelect
            language={language}
            setLanguage={setLanguage}
            messages={messages}
          />
        </Flex>
      </Flex>
    </>
  )
}

export default SettingsPage
