import { Box, Button, Flex } from 'theme-ui'
import Modal from './Modal'
import { reviewUrl } from 'utils/constants'

const RatingModal = ({ isOpen, onClose, onRate, messages }) => {
  const handleAnswer = (enjoying) => {
    chrome.storage.local.set({ rated: true }).then(() => {
      onRate()
      if (enjoying) {
        window.open(reviewUrl, '_blank')
      }
    })
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} width="280px">
      <Box
        sx={{
          mt: '8px',
          mb: '26px',
          textAlign: 'center',
          fontSize: '18px',
          fontWeight: 400,
          color: 'black',
        }}
      >
        {messages.enjoyingQuestion}
      </Box>
      <Flex sx={{ gap: '12px', width: '100%' }}>
        <Button
          id="ratingYesButton"
          onClick={() => handleAnswer(true)}
          variant="styles.baseButton"
        >
          {messages.ratingYes}
        </Button>
        <Button
          id="ratingNoButton"
          onClick={() => handleAnswer(false)}
          variant="styles.outlineButton"
        >
          {messages.ratingNo}
        </Button>
      </Flex>
    </Modal>
  )
}

export default RatingModal
