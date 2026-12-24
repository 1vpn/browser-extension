import { Box, Flex, Text } from 'theme-ui'
import Check from 'assets/check.svg'

// The card of the paid plan on the page that asks to choose a plan: its
// benefits, then under a line the price, the regular price crossed out and
// what the plan saves, and the button.
const PlanCard = ({
  title,
  features = [],
  price,
  priceText = '',
  regularPrice,
  saving,
  button,
}) => {
  // The text is "{price} / month" in the word order of the language. The
  // price itself stands out from the words around it.
  const [beforePrice, afterPrice = ''] = priceText.split('{price}')

  return (
    <Flex
      sx={{
        flexDirection: 'column',
        p: '24px',
        borderRadius: '12px',
        border: '1px solid',
        borderColor: 'blue70',
        backgroundColor: 'white',
        boxShadow: 'card',
      }}
    >
      <Text sx={{ fontSize: '20px' }}>{title}</Text>
      <Flex
        sx={{
          flexDirection: 'column',
          gap: '17px',
          mt: '24px',
        }}
      >
        {features.map((feature, index) => (
          <Flex key={index} sx={{ alignItems: 'center', gap: '12px' }}>
            <Box
              as={Check}
              sx={{
                height: '20px',
                width: '20px',
                flexShrink: 0,
                color: 'blue',
              }}
            />
            <Text sx={{ fontSize: '14px', fontWeight: 300 }}>{feature}</Text>
          </Flex>
        ))}
      </Flex>
      <Flex
        sx={{
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          mt: '24px',
          pt: '20px',
          borderTop: '1px solid',
          borderColor: 'borderGrey',
        }}
      >
        <Flex
          sx={{
            alignItems: 'baseline',
            flexWrap: 'wrap',
            columnGap: '8px',
            minWidth: 0,
          }}
        >
          <Text
            id="premiumPrice"
            sx={{ fontSize: '13px', color: 'grey', fontWeight: 300 }}
          >
            {beforePrice}
            <Text sx={{ fontSize: '18px', color: 'black', fontWeight: 400 }}>
              {price}
            </Text>
            {afterPrice}
          </Text>
          <Text
            as="s"
            id="premiumRegularPrice"
            sx={{ fontSize: '13px', color: 'grey', fontWeight: 300 }}
          >
            {regularPrice}
          </Text>
        </Flex>
        <Box
          id="premiumSaving"
          sx={{
            flexShrink: 0,
            p: '4px 11px',
            borderRadius: '8px',
            bg: 'blue',
            fontSize: '12px',
            lineHeight: '16px',
            color: 'white',
            whiteSpace: 'nowrap',
          }}
        >
          {saving}
        </Box>
      </Flex>
      <Box sx={{ mt: '20px' }}>{button}</Box>
    </Flex>
  )
}

export default PlanCard
