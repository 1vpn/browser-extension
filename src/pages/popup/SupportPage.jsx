import { useContext } from 'react'
import { Flex, Box, Text } from 'theme-ui'
import { PageContext } from 'context/PageContext'
import PageHeader from './PageHeader'
import Arrow from 'assets/arrow.svg'
import CircleHelp from 'assets/circleHelp.svg'
import Mail from 'assets/mail.svg'
import ShieldCheck from 'assets/shieldCheck.svg'
import FileText from 'assets/fileText.svg'
import CreditCard from 'assets/creditCard.svg'

// The links of the app's Support page: each opens its page of the site in a
// new tab, on the address the extension reaches the site at. The version of
// the extension is below them, as in the app.
const links = [
  { id: 'faqLink', icon: CircleHelp, text: 'faq', path: '/#faq' },
  { id: 'contactUsLink', icon: Mail, text: 'contactUs', path: '/contact-us/' },
  {
    id: 'privacyPolicyLink',
    icon: ShieldCheck,
    text: 'privacyPolicy',
    path: '/privacy-policy/',
  },
  {
    id: 'termsOfServiceLink',
    icon: FileText,
    text: 'termsOfService',
    path: '/terms-of-service/',
  },
  {
    id: 'refundPolicyLink',
    icon: CreditCard,
    text: 'refundPolicy',
    path: '/refund-policy/',
  },
]

const SupportPage = ({ activeUrl, messages }) => {
  const { goBackPage } = useContext(PageContext)

  return (
    <>
      <PageHeader
        left={<Text sx={{ fontSize: '20px' }}>{messages.support}</Text>}
        rightIcon={Arrow}
        onRightClick={goBackPage}
      />
      <Flex
        sx={{
          flexDirection: 'column',
          flex: 1,
          gap: '12px',
          p: '16px 22px',
        }}
      >
        {links.map(({ id, icon, text, path }) => (
          <Flex
            key={id}
            as="a"
            id={id}
            href={`https://${activeUrl}${path}`}
            target="_blank"
            sx={{
              alignItems: 'center',
              gap: '16px',
              p: '16px 20px',
              border: '1px solid',
              borderColor: 'borderGrey',
              borderRadius: '8px',
              bg: 'white',
              fontSize: '14px',
              color: 'inherit',
              textDecoration: 'none',
              cursor: 'pointer',
              transition: 'all 0.2s ease-in-out',
              ':hover': {
                bg: 'borderGrey50',
              },
            }}
          >
            <Box
              as={icon}
              sx={{
                height: '18px',
                width: '18px',
                color: 'grey',
                flexShrink: 0,
              }}
            />
            <Box sx={{ flex: 1, minWidth: 0 }}>{messages[text]}</Box>
          </Flex>
        ))}
        <Text
          sx={{
            mt: '4px',
            fontSize: '12px',
            color: 'grey',
            fontWeight: 300,
            textAlign: 'center',
          }}
        >
          v{chrome.runtime.getManifest().version}
        </Text>
      </Flex>
    </>
  )
}

export default SupportPage
