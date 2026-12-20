import { Box, Flex } from 'theme-ui'
import Zap from 'assets/zap.svg'

const AutomaticIcon = ({ size = '32px' }) => (
  <Flex
    sx={{
      height: size,
      width: size,
      flexShrink: 0,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: '6px',
      bg: 'blue10',
    }}
  >
    <Box as={Zap} sx={{ height: '18px', width: '18px', color: 'blue' }} />
  </Flex>
)

export default AutomaticIcon
