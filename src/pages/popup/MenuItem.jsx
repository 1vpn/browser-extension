import { Flex, Box } from 'theme-ui'
import { mirrorInRtl } from 'utils/direction'

// A row of the menu: an icon and a title. With `href` it is a link that
// opens in a new tab, otherwise a button. Every row is a rounded bar set in
// from the edges: a highlighted row shows it in light blue all the time, the
// other rows in grey while the pointer is on them.
const MenuItem = ({
  id,
  icon,
  title,
  href,
  onClick,
  mirrorIcon,
  highlighted,
}) => {
  return (
    <Flex
      as={href ? 'a' : 'button'}
      id={id}
      role="menuitem"
      href={href}
      target={href ? '_blank' : undefined}
      type={href ? undefined : 'button'}
      onClick={onClick}
      sx={{
        alignItems: 'center',
        gap: '16px',
        width: 'calc(100% - 24px)',
        boxSizing: 'border-box',
        mx: '12px',
        p: '12px 10px',
        border: 0,
        borderRadius: '8px',
        fontFamily: 'inherit',
        fontSize: '15px',
        fontWeight: 'inherit',
        lineHeight: '20px',
        textAlign: 'start',
        textDecoration: 'none',
        cursor: 'pointer',
        transition: 'background-color 0.2s ease-in-out',
        ...(highlighted
          ? {
              mt: '4px',
              mb: '6px',
              bg: 'blue10',
              color: 'darkBlue',
              ':hover': {
                bg: 'rgba(16, 108, 213, 0.16)',
              },
            }
          : {
              my: '1px',
              bg: 'transparent',
              color: 'inherit',
              ':hover': {
                bg: 'borderGrey50',
              },
            }),
      }}
    >
      <Box
        as={icon}
        sx={{
          height: '18px',
          width: '18px',
          color: highlighted ? 'blue' : 'grey',
          flexShrink: 0,
          ...(mirrorIcon ? mirrorInRtl : {}),
        }}
      />
      <Box sx={{ flex: 1, minWidth: 0 }}>{title}</Box>
    </Flex>
  )
}

export default MenuItem
