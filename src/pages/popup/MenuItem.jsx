import { Flex, Box } from 'theme-ui'
import { mirrorInRtl } from 'utils/direction'

// A row of the menu: an icon and a title. With `href` it is a link that
// opens in a new tab, otherwise a button. Every row is a rounded bar set in
// from the edges: a highlighted row shows it in light blue all the time, the
// other rows in grey while the pointer is on them. A `badge` is a short text
// on a blue label at the end of the row.
const MenuItem = ({
  id,
  icon,
  title,
  href,
  onClick,
  mirrorIcon,
  highlighted,
  badge,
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
        width: 'calc(100% - 20px)',
        boxSizing: 'border-box',
        mx: '10px',
        p: '12px 14px',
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
      {badge && (
        <Box
          className="menuItemBadge"
          sx={{
            flexShrink: 0,
            // Taller than the line of the title: it must not make the row
            // taller than the others.
            my: '-2px',
            p: '4px 11px',
            borderRadius: '8px',
            bg: 'blue',
            fontSize: '12px',
            fontWeight: 500,
            lineHeight: '16px',
            color: 'white',
            whiteSpace: 'nowrap',
          }}
        >
          {badge}
        </Box>
      )}
    </Flex>
  )
}

export default MenuItem
