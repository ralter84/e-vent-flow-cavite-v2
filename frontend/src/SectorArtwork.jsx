import './SectorArtwork.css'

const stars = [
  [8, 22],
  [19, 47],
  [29, 16],
  [46, 31],
  [58, 13],
  [87, 28],
  [94, 54],
]

function StudioArtwork() {
  return (
    <div className="sector-art sector-art--studio" aria-hidden="true">
      {stars.map(([left, top], index) => (
        <span
          key={index}
          className="sector-art__star"
          style={{
            left: `${left}%`,
            top: `${top}%`,
            '--star-delay': `${index * -0.65}s`,
          }}
        />
      ))}

      <span className="sector-art__studio-sun" />

      <div className="sector-art__couple">
        <span className="sector-art__person sector-art__person--dress" />
        <span className="sector-art__person sector-art__person--suit" />
      </div>
    </div>
  )
}

function CartArtwork() {
  return (
    <div className="sector-art sector-art--cart" aria-hidden="true">
      <div className="sector-art__cart">
        <div className="sector-art__awning" />
        <span className="sector-art__bread" />
        <span className="sector-art__counter" />

        {[38, 50, 62].map((left, index) => (
          <span
            key={left}
            className="sector-art__steam"
            style={{
              left: `${left}%`,
              '--steam-delay': `${index * -0.8}s`,
            }}
          />
        ))}
      </div>
    </div>
  )
}

function ProjectorArtwork() {
  return (
    <div className="sector-art sector-art--projector" aria-hidden="true">
      <span className="sector-art__beam" />

      <div className="sector-art__screen">
        <div className="sector-art__screen-scene">
          <span className="sector-art__screen-sun" />
          <span className="sector-art__mountains" />
        </div>
      </div>
    </div>
  )
}

const artworkBySector = {
  SUNDAY_COLOR_STUDIO: StudioArtwork,
  SNOOPDOUGH_RENTAL_CART: CartArtwork,
  PROJECTOR_RENTAL_CAVITE: ProjectorArtwork,
}

export default function SectorArtwork({ sector }) {
  const Artwork = artworkBySector[sector]
  return Artwork ? <Artwork /> : null
}