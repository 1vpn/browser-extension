import { Fragment, useState, useContext } from 'react'
import { Flex, Text } from 'theme-ui'
import { PageContext } from 'context/PageContext'
import flags from 'utils/flags'
import PageHeader from './PageHeader'
import Location from './Location'
import AutomaticIcon from './AutomaticIcon'
import RatingModal from './RatingModal'
import Arrow from 'assets/arrow.svg'

const LocationsPage = ({
  activeUrl,
  locations,
  currentCityCode,
  automaticLocation,
  handleLocationToggle,
  handleAutomaticToggle,
  messages,
  isPremium,
}) => {
  const { goBackPage } = useContext(PageContext)
  const [ratingPromptLocation, setRatingPromptLocation] = useState(null)

  const sortedLocations = Object.values(locations).sort((a, b) => {
    if (!isPremium) {
      const aIsPremium = a.isPremium ? 1 : 0
      const bIsPremium = b.isPremium ? 1 : 0
      if (aIsPremium !== bIsPremium) return aIsPremium - bIsPremium
    }
    const countryCompare = (a.country || '').localeCompare(b.country || '')
    if (countryCompare !== 0) return countryCompare
    return (a.city || '').localeCompare(b.city || '')
  })

  return (
    <>
      <PageHeader
        left={<Text sx={{ fontSize: '20px' }}>{messages.locations}</Text>}
        rightIcon={Arrow}
        onRightClick={goBackPage}
      />
      <RatingModal
        messages={messages}
        isOpen={!!ratingPromptLocation}
        onClose={() => {
          const location = ratingPromptLocation
          setRatingPromptLocation(null)
          handleLocationToggle(location)
        }}
        onRate={() => setRatingPromptLocation(null)}
      />
      <Flex
        sx={{
          position: 'relative',
          flexDirection: 'column',
          maxHeight: '525px',
          overflowY: 'overlay',
          overflowX: 'hidden',
          // p: isFirefox ? '0 24px 24px 0' : '0 18px 24px 0',
        }}
      >
        <Flex sx={{ flexDirection: 'column', gap: '12px', p: '16px 22px' }}>
          <Location
            id="automaticLocation"
            title={messages.automatic}
            subTitle={messages.fastestAvailable}
            leading={<AutomaticIcon />}
            checked={automaticLocation}
            onSelect={handleAutomaticToggle}
          />
          {sortedLocations.map((location, index) => {
            const previous = sortedLocations[index - 1]
            const startsSection =
              !isPremium &&
              (index === 0 || !!previous.isPremium !== !!location.isPremium)
            return (
              <Fragment key={location.cityCode}>
                {startsSection && (
                  <Text
                    sx={{
                      mt: '10px',
                      mb: '2px',
                      fontSize: '14px',
                      color: 'grey',
                    }}
                  >
                    {location.isPremium ? messages.upgrade : messages.free}
                  </Text>
                )}
                <Location
                  activeUrl={activeUrl}
                  title={messages[location.cityCode]}
                  subTitle={messages[location.countryCode]}
                  id={location.cityCode}
                  checked={
                    !automaticLocation && currentCityCode === location.cityCode
                  }
                  location={location}
                  handleLocationToggle={handleLocationToggle}
                  setRatingPromptLocation={setRatingPromptLocation}
                  icon={flags[location.cityCode]}
                  isPremium={location.isPremium}
                />
              </Fragment>
            )
          })}
        </Flex>
      </Flex>
    </>
  )
}

export default LocationsPage
