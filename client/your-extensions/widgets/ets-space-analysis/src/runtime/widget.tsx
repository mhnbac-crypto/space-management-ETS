
import { React, type AllWidgetProps } from 'jimu-core'
import { JimuMapViewComponent, type JimuMapView } from 'jimu-arcgis'
import FeatureLayer from 'esri/layers/FeatureLayer'
import UniqueValueRenderer from 'esri/renderers/UniqueValueRenderer'
import MeshSymbol3D from 'esri/symbols/MeshSymbol3D'
import FillSymbol3DLayer from 'esri/symbols/FillSymbol3DLayer'
import PopupTemplate from 'esri/PopupTemplate'
import CustomContent from 'esri/popup/content/CustomContent'
import * as reactiveUtils from 'esri/core/reactiveUtils'
import type { IMConfig } from '../config'

import scheduleData from '../data/schedule.json'

// ==========================================
// 1. CONFIGURATION
// ==========================================

const LAYER_NAME = 'ETS_Salles_Clean_3D'

const BUILDING_FIELD = 'Batiment_Global'
const FLOOR_FIELD = 'Etage_Global'
const ROOM_FIELD = 'No_Local_Global'

const FEATURE_URL =
  'https://services7.arcgis.com/QCDgNbu0znReMpjr/arcgis/rest/services/ETS_Salles_Clean_3D_V2/FeatureServer/0'

const TIME_ZONE = 'America/Toronto'
const REFRESH_INTERVAL = 60000

// Provisional semester dates

const SEMESTER_START = '2026-09-01'
const SEMESTER_END = '2026-12-11'

const EXCLUDED_DATES: string[] = []

const OCCUPANCY_FIELD = '__scheduled_occupancy__'

const OCCUPIED = 'Scheduled occupied'
const AVAILABLE = 'No scheduled course'
const UNKNOWN = 'Not applicable / unknown'

const OCCUPANCY_COLORS: Record<string, string> = {
  [OCCUPIED]: '#E57373',
  [AVAILABLE]: '#81C784',
  [UNKNOWN]: '#BDBDBD'
}

const ANALYSIS_OPTIONS = [
  { label: 'Original colors', field: '' },
  { label: 'Catégorie MEQ', field: 'Catégorie_MEQ' },
  { label: 'Description_Juridiction', field: 'Description_Juridiction' },
  { label: 'Catégorie Espace', field: 'Description_Catégorie_Espace' },
  { label: 'Statut de la salle', field: 'Statut_Salle' },
  { label: 'Scheduled Occupancy', field: OCCUPANCY_FIELD }
]

// ==========================================
// 2. COLOR PALETTE
// ==========================================

const COLORS = [
  '#6699CC',
  '#E6B566',
  '#75B798',
  '#B39DDB',
  '#E58B8B',
  '#65B9C5',
  '#D6A5C9',
  '#A8C66C',
  '#F0A878',
  '#8497C9',
  '#C4B078',
  '#82C9BC',
  '#C98D70',
  '#9D91C2',
  '#D6CB75',
  '#709CB0',
  '#D985AA',
  '#92B87B',
  '#B5A08A',
  '#77A6E0'
]

const NO_DATA_COLOR = '#BDBDBD'
const NO_DATA_KEY = '__NO_DATA__'

// ==========================================
// 3. INTERFACES
// ==========================================

interface SpaceRecord {
  building: string
  floor: string
  room: string
  attributes: Record<string, any>
}

interface CourseRecord {
  room: string
  course: string
  day: string
  start: string
  end: string
  groupe?: string
  activite?: string
  enseignant?: string
  courseTitle?: string
  date?: string
}

interface CategoryStatistic {
  key: string
  value: string
  color: string
  count: number
  isNoData: boolean
}

interface CampusTime {
  date: string
  day: string
  time: string
}

// ==========================================
// 4. HELPER FUNCTIONS
// ==========================================

const sqlValue = (value: string) =>
  "'" + value.replace(/'/g, "''") + "'"

const isNoData = (value: any) =>
  value === null ||
  value === undefined ||
  String(value).trim() === ''

const normalizeRoom = (value: any): string =>
  String(value ?? '').trim().toUpperCase()

const sortValues = (a: string, b: string) =>
  a.localeCompare(b, undefined, { numeric: true })

const getColor = (index: number): string => {
  if (index < COLORS.length) {
    return COLORS[index]
  }

  return `hsl(${(index * 137.508) % 360}, 55%, 60%)`
}

const createSymbol = (color: string) =>
  new MeshSymbol3D({
    symbolLayers: [
      new FillSymbol3DLayer({
        material: {
          color,
          colorMixMode: 'replace'
        }
      })
    ]
  })

// ==========================================
// 5. PREPARE JSON SCHEDULE DATA
// ==========================================

const schedules: CourseRecord[] =
  scheduleData as CourseRecord[]

const physicalSchedules = schedules.filter(item =>
  /^[A-Z]+-\d/.test(normalizeRoom(item.room))
)

const scheduleByRoom =
  new Map<string, CourseRecord[]>()

for (const item of physicalSchedules) {
  const room = normalizeRoom(item.room)

  if (!scheduleByRoom.has(room)) {
    scheduleByRoom.set(room, [])
  }

  scheduleByRoom.get(room).push(item)
}

const scheduledRoomIDs =
  new Set(scheduleByRoom.keys())

// ==========================================
// 6. MONTRÉAL DATE AND TIME
// ==========================================

const getMontrealTime = (
  date: Date = new Date()
): CampusTime => {

  const formatter = new Intl.DateTimeFormat(
    'en-CA',
    {
      timeZone: TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }
  )

  const parts = formatter.formatToParts(date)

  const getPart = (type: string) =>
    parts.find(part => part.type === type)?.value || ''

  return {
    date:
      `${getPart('year')}-${getPart('month')}-${getPart('day')}`,
    day: getPart('weekday'),
    time:
      `${getPart('hour')}:${getPart('minute')}`
  }
}

const getTestCampusTime = (
  date: string,
  time: string
): CampusTime => {

  const day = new Intl.DateTimeFormat(
    'en-US',
    {
      weekday: 'short',
      timeZone: 'UTC'
    }
  ).format(new Date(date + 'T12:00:00Z'))

  return { date, day, time }
}

const toMinutes = (time: string): number => {

  if (!/^\d{1,2}:\d{2}$/.test(time || '')) {
    return NaN
  }

  const [hour, minute] =
    time.split(':').map(Number)

  if (
    hour < 0 ||
    hour > 24 ||
    minute < 0 ||
    minute > 59 ||
    (hour === 24 && minute !== 0)
  ) {
    return NaN
  }

  return hour * 60 + minute
}

const isTeachingPeriod = (
  campusTime: CampusTime
): boolean => {

  return (
    campusTime.date >= SEMESTER_START &&
    campusTime.date <= SEMESTER_END &&
    !EXCLUDED_DATES.includes(campusTime.date)
  )
}

// ==========================================
// 7. CALCULATE CURRENT COURSES
// ==========================================

const getCurrentCourses = (
  room: string,
  campusTime: CampusTime
): CourseRecord[] => {

  if (!isTeachingPeriod(campusTime)) {
    return []
  }

  const roomSchedules =
    scheduleByRoom.get(normalizeRoom(room)) || []

  const currentMinutes =
    toMinutes(campusTime.time)

  return roomSchedules.filter(item => {

    if (item.date) {

      if (item.date !== campusTime.date) {
        return false
      }

    } else {

      if (item.day !== campusTime.day) {
        return false
      }

    }

    const startMinutes = toMinutes(item.start)
    const endMinutes = toMinutes(item.end)

    if (
      !Number.isFinite(startMinutes) ||
      !Number.isFinite(endMinutes) ||
      endMinutes <= startMinutes
    ) {
      return false
    }

    return (
      currentMinutes >= startMinutes &&
      currentMinutes < endMinutes
    )
  })
}

// ==========================================
// 8. CALCULATE OCCUPANCY STATUS
// ==========================================

const getOccupancyStatus = (
  room: string,
  campusTime: CampusTime
): string => {

  const normalizedRoom = normalizeRoom(room)

  if (
    !scheduledRoomIDs.has(normalizedRoom) ||
    !isTeachingPeriod(campusTime)
  ) {
    return UNKNOWN
  }

  const currentCourses =
    getCurrentCourses(normalizedRoom, campusTime)

  return currentCourses.length > 0
    ? OCCUPIED
    : AVAILABLE
}

// ==========================================
// 9. PIE CHART GEOMETRY
// ==========================================

const createPieSlice = (
  startAngle: number,
  endAngle: number
): string => {

  const center = 100
  const radius = 90

  const start =
    (startAngle - 90) * Math.PI / 180

  const end =
    (endAngle - 90) * Math.PI / 180

  const x1 = center + radius * Math.cos(start)
  const y1 = center + radius * Math.sin(start)

  const x2 = center + radius * Math.cos(end)
  const y2 = center + radius * Math.sin(end)

  const largeArc =
    endAngle - startAngle > 180 ? 1 : 0

  return `
    M ${center} ${center}
    L ${x1} ${y1}
    A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2}
    Z
  `
}

// ==========================================
// 10. MAIN WIDGET
// ==========================================

const Widget = (props: AllWidgetProps<IMConfig>) => {

  const [jimuMapView, setJimuMapView] =
    React.useState<JimuMapView>(null)

  const [campusLayer, setCampusLayer] =
    React.useState<any>(null)

  const [locations, setLocations] =
    React.useState<SpaceRecord[]>([])

  const [building, setBuilding] =
    React.useState<string[]>([])

  const [floor, setFloor] =
    React.useState<string[]>([])

  const [analysis, setAnalysis] =
    React.useState('')

  const [selectedCategory, setSelectedCategory] =
    React.useState<string | null>(null)

  const [loading, setLoading] =
    React.useState(false)

  const [error, setError] =
    React.useState('')

  const [rendererError, setRendererError] =
    React.useState('')

  const [filterError, setFilterError] =
    React.useState('')

  const [popupError, setPopupError] =
    React.useState('')

  const [liveTime, setLiveTime] =
    React.useState<CampusTime>(getMontrealTime())

  const [testMode, setTestMode] =
    React.useState(false)

  const [testDate, setTestDate] =
    React.useState('2026-11-23')

  const [testTime, setTestTime] =
    React.useState('10:30')

  const originalExpression =
    React.useRef('')

  const originalRenderer =
    React.useRef<any>(null)

  const originalPopup =
    React.useRef<any>(null)

  // NEW: Store the currently required filter.

  const activeFilterRef =
    React.useRef<string | null>(null)

  // NEW: Prevent repeated renderer updates.

  const lastRendererSignature =
    React.useRef<string | null>(null)

  // ========================================
  // 11. AUTOMATIC TIME UPDATE
  // ========================================

  React.useEffect(() => {

    const updateTime = () => {
      setLiveTime(getMontrealTime())
    }

    updateTime()

    const timer = window.setInterval(
      updateTime,
      REFRESH_INTERVAL
    )

    return () => {
      window.clearInterval(timer)
    }

  }, [])

  const campusTime = React.useMemo(() => {

    if (testMode && testDate && testTime) {
      return getTestCampusTime(testDate, testTime)
    }

    return liveTime

  }, [liveTime, testMode, testDate, testTime])

  const campusTimeRef =
    React.useRef(campusTime)

  campusTimeRef.current = campusTime

  const teachingPeriod =
    isTeachingPeriod(campusTime)

  // ========================================
  // 12. CONNECT TO CAMPUS MODEL
  // ========================================

  React.useEffect(() => {

    if (!jimuMapView) return

    let cancelled = false
    let targetLayer: any = null
    let baseExpression = ''
    let baseRenderer: any = null
    let basePopup: any = null
    let basePopupEnabled = true
    let source: FeatureLayer = null

    const initialize = async () => {

      setLoading(true)
      setError('')
      setRendererError('')
      setFilterError('')
      setPopupError('')
      setCampusLayer(null)
      setLocations([])
      setBuilding([])
      setFloor([])
      setAnalysis('')
      setSelectedCategory(null)

      activeFilterRef.current = null
      lastRendererSignature.current = null

      try {

        const view = jimuMapView.view

        await view.when()

        if (cancelled) return

        const layer: any =
          view.map.allLayers.find(item =>
            item.title === LAYER_NAME &&
            item.type === 'scene'
          )

        if (!layer) {
          throw new Error(
            'Campus scene layer not found.'
          )
        }

        await layer.load()

        if (cancelled) return

        targetLayer = layer

        baseExpression =
          layer.definitionExpression || ''

        baseRenderer =
          layer.renderer?.clone() || null

        basePopup =
          layer.popupTemplate?.clone() || null

        basePopupEnabled =
          layer.popupEnabled

        originalExpression.current =
          baseExpression

        originalRenderer.current =
          baseRenderer

        originalPopup.current =
          basePopup

        source = new FeatureLayer({
          url: FEATURE_URL
        })

        await source.load()

        if (cancelled) return

        const requiredFields = [
          BUILDING_FIELD,
          FLOOR_FIELD,
          ROOM_FIELD,
          ...ANALYSIS_OPTIONS
            .map(option => option.field)
            .filter(field =>
              field !== '' &&
              field !== OCCUPANCY_FIELD
            )
        ]

        const query = source.createQuery()

        query.where =
          baseExpression || '1=1'

        const ids =
          await source.queryObjectIds(query)

        const records: SpaceRecord[] = []

        const batchSize = 500

        for (
          let i = 0;
          i < ids.length;
          i += batchSize
        ) {

          if (cancelled) return

          const batchQuery =
            source.createQuery()

          batchQuery.objectIds =
            ids.slice(i, i + batchSize)

          batchQuery.outFields =
            requiredFields

          batchQuery.returnGeometry = false

          const result =
            await source.queryFeatures(batchQuery)

          for (const feature of result.features) {

            const attributes =
              feature.attributes

            records.push({
              building: String(
                attributes[BUILDING_FIELD] ?? ''
              ),
              floor: String(
                attributes[FLOOR_FIELD] ?? ''
              ),
              room: normalizeRoom(
                attributes[ROOM_FIELD]
              ),
              attributes
            })
          }
        }

        if (!cancelled) {
          setLocations(records)
          setCampusLayer(layer)
        }

      } catch (err) {

        if (!cancelled) {
          setError(String(err))
        }

      } finally {

        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    initialize()

    return () => {

      cancelled = true

      // Disable filter protection before
      // restoring the original layer.

      activeFilterRef.current = null
      lastRendererSignature.current = null

      if (targetLayer) {

        targetLayer.definitionExpression =
          baseExpression

        targetLayer.renderer =
          baseRenderer
            ? baseRenderer.clone()
            : null

        targetLayer.popupTemplate =
          basePopup

        targetLayer.popupEnabled =
          basePopupEnabled
      }

      if (source) {
        source.destroy()
      }
    }

  }, [jimuMapView])

  // ========================================
  // 13. CALCULATE ROOM OCCUPANCY
  // ========================================

  const occupancyByRoom = React.useMemo(() => {

    const result = new Map<string, string>()

    for (const item of locations) {

      if (!result.has(item.room)) {

        result.set(
          item.room,
          getOccupancyStatus(
            item.room,
            campusTime
          )
        )
      }
    }

    return result

  }, [locations, campusTime])

  // ========================================
  // 14. BUILDING OPTIONS
  // ========================================

  const buildings = React.useMemo(() => {

    return Array.from(
      new Set(
        locations
          .map(item => item.building)
          .filter(value => value.trim() !== '')
      )
    ).sort(sortValues)

  }, [locations])

  // ========================================
  // 15. FLOOR OPTIONS
  // ========================================

  const floors = React.useMemo(() => {

    return Array.from(
      new Set(
        locations
          .filter(item =>
            building.length === 0 ||
            building.includes(item.building)
          )
          .map(item => item.floor)
          .filter(value => value.trim() !== '')
      )
    ).sort(sortValues)

  }, [locations, building])

  // ========================================
  // 16. FILTER SPACE RECORDS
  // ========================================

  const filteredLocations = React.useMemo(() => {

    return locations.filter(item =>
      (
        building.length === 0 ||
        building.includes(item.building)
      )
      &&
      (
        floor.length === 0 ||
        floor.includes(item.floor)
      )
    )

  }, [locations, building, floor])

  const spaceCount =
    filteredLocations.length

  // ========================================
  // 17. OCCUPANCY SUMMARY
  // ========================================

  const occupancySummary = React.useMemo(() => {

    const uniqueRooms = new Set(
      filteredLocations
        .map(item => item.room)
        .filter(room =>
          scheduledRoomIDs.has(room)
        )
    )

    let occupied = 0
    let available = 0
    let unknown = 0

    for (const room of uniqueRooms) {

      const status =
        occupancyByRoom.get(room)

      if (status === OCCUPIED) {
        occupied += 1
      } else if (status === AVAILABLE) {
        available += 1
      } else {
        unknown += 1
      }
    }

    const total = occupied + available

    return {
      occupied,
      available,
      unknown,
      total,
      rate:
        total > 0
          ? occupied / total * 100
          : null
    }

  }, [filteredLocations, occupancyByRoom])

  // ========================================
  // 18. GENERATE ANALYSIS CATEGORIES
  // ========================================

  const categories = React.useMemo(() => {

    if (!analysis) return []

    if (analysis === OCCUPANCY_FIELD) {

      return [
        {
          value: OCCUPIED,
          color: OCCUPANCY_COLORS[OCCUPIED]
        },
        {
          value: AVAILABLE,
          color: OCCUPANCY_COLORS[AVAILABLE]
        },
        {
          value: UNKNOWN,
          color: OCCUPANCY_COLORS[UNKNOWN]
        }
      ]
    }

    const uniqueValues = Array.from(
      new Set(
        locations
          .map(item => item.attributes[analysis])
          .filter(value => !isNoData(value))
          .map(value => String(value))
      )
    ).sort(sortValues)

    return uniqueValues.map((value, index) => ({
      value,
      color: getColor(index)
    }))

  }, [locations, analysis])

  // ========================================
  // 19. UPDATE 3D MODEL COLORS
  // ========================================

  React.useEffect(() => {

    if (!campusLayer) return

    setRendererError('')

    try {

      // Restore original colors.

      if (!analysis) {

        if (
          lastRendererSignature.current !== 'original'
        ) {

          campusLayer.renderer =
            originalRenderer.current
              ? originalRenderer.current.clone()
              : null

          lastRendererSignature.current =
            'original'
        }

        return
      }

      // Scheduled occupancy renderer.

      if (analysis === OCCUPANCY_FIELD) {

        const roomFieldExists =
          campusLayer.fields?.some(
            field => field.name === ROOM_FIELD
          )

        if (!roomFieldExists) {
          throw new Error(
            'Room field not found in scene layer.'
          )
        }

        const rawRoomValues = Array.from(
          new Set(
            locations
              .map(item =>
                item.attributes[ROOM_FIELD]
              )
              .filter(value => !isNoData(value))
              .map(value => String(value))
          )
        ).sort(sortValues)

        const roomStatuses = rawRoomValues
          .filter(rawRoom =>
            scheduledRoomIDs.has(
              normalizeRoom(rawRoom)
            )
          )
          .map(rawRoom => ({
            room: rawRoom,
            status:
              occupancyByRoom.get(
                normalizeRoom(rawRoom)
              ) || UNKNOWN
          }))

        // NEW: Only update the renderer if
        // the actual occupancy status changes.

        const signature =
          JSON.stringify([
            OCCUPANCY_FIELD,
            roomStatuses
          ])

        if (
          lastRendererSignature.current === signature
        ) {
          return
        }

        const uniqueValueInfos =
          roomStatuses.map(item => ({
            value: item.room,
            label: item.status,
            symbol: createSymbol(
              OCCUPANCY_COLORS[item.status]
            )
          }))

        campusLayer.renderer =
          new UniqueValueRenderer({
            field: ROOM_FIELD,
            defaultSymbol:
              createSymbol(
                OCCUPANCY_COLORS[UNKNOWN]
              ),
            defaultLabel: UNKNOWN,
            uniqueValueInfos
          })

        lastRendererSignature.current =
          signature

        return
      }

      // Other analysis types.

      const fieldExists =
        campusLayer.fields?.some(
          field => field.name === analysis
        )

      if (!fieldExists) {
        throw new Error(
          'Analysis field not found: ' + analysis
        )
      }

      const signature =
        JSON.stringify([analysis, categories])

      if (
        lastRendererSignature.current === signature
      ) {
        return
      }

      campusLayer.renderer =
        new UniqueValueRenderer({
          field: analysis,
          defaultSymbol:
            createSymbol(NO_DATA_COLOR),
          defaultLabel: 'No data',
          uniqueValueInfos:
            categories.map(category => ({
              value: category.value,
              label: category.value,
              symbol: createSymbol(category.color)
            }))
        })

      lastRendererSignature.current =
        signature

    } catch (err) {

      setRendererError(String(err))

      lastRendererSignature.current = null

      campusLayer.renderer =
        originalRenderer.current
          ? originalRenderer.current.clone()
          : null
    }

  }, [
    campusLayer,
    analysis,
    categories,
    locations,
    occupancyByRoom
  ])

  // ========================================
  // 20. CALCULATE PIE CHART STATISTICS
  // ========================================

  const statistics = React.useMemo(() => {

    if (!analysis) return []

    const counts = new Map<string, number>()

    let missingCount = 0

    for (const item of filteredLocations) {

      const value =
        analysis === OCCUPANCY_FIELD
          ? occupancyByRoom.get(item.room) || UNKNOWN
          : item.attributes[analysis]

      if (isNoData(value)) {

        missingCount += 1

      } else {

        const categoryValue = String(value)

        counts.set(
          categoryValue,
          (counts.get(categoryValue) || 0) + 1
        )
      }
    }

    const data: CategoryStatistic[] =
      categories
        .map(category => ({
          key: 'category:' + category.value,
          value: category.value,
          color: category.color,
          count: counts.get(category.value) || 0,
          isNoData: false
        }))
        .filter(item => item.count > 0)
        .sort((a, b) => b.count - a.count)

    if (missingCount > 0) {

      data.push({
        key: NO_DATA_KEY,
        value: 'No data',
        color: NO_DATA_COLOR,
        count: missingCount,
        isNoData: true
      })
    }

    return data

  }, [
    categories,
    filteredLocations,
    analysis,
    occupancyByRoom
  ])

  // ========================================
  // 21. GENERATE PIE CHART SLICES
  // ========================================

  const pieData = React.useMemo(() => {

    const total = statistics.reduce(
      (sum, item) => sum + item.count,
      0
    )

    let currentAngle = 0

    return statistics.map(item => {

      const percentage =
        total > 0
          ? item.count / total * 100
          : 0

      const startAngle = currentAngle

      const endAngle =
        startAngle + percentage * 3.6

      currentAngle = endAngle

      return {
        ...item,
        percentage,
        startAngle,
        endAngle
      }
    })

  }, [statistics])

  const activeCategory =
    statistics.find(
      item => item.key === selectedCategory
    )

  React.useEffect(() => {

    if (selectedCategory && !activeCategory) {
      setSelectedCategory(null)
    }

  }, [selectedCategory, activeCategory])

  // ========================================
  // 22. APPLY FILTERS TO 3D MODEL
  // ========================================

  React.useEffect(() => {

    if (!campusLayer) return

    setFilterError('')

    try {

      const conditions: string[] = []

      if (originalExpression.current) {

        conditions.push(
          '(' + originalExpression.current + ')'
        )
      }

      // Building filter.

      if (building.length > 0) {

        conditions.push(
          BUILDING_FIELD +
          ' IN (' +
          building.map(sqlValue).join(', ') +
          ')'
        )
      }

      // Floor filter.

      if (floor.length > 0) {

        conditions.push(
          FLOOR_FIELD +
          ' IN (' +
          floor.map(sqlValue).join(', ') +
          ')'
        )
      }

      // Scheduled occupancy category filter.

      if (
        analysis === OCCUPANCY_FIELD &&
        activeCategory
      ) {

        const coveredRoomValues = Array.from(
          new Set(
            locations
              .filter(item =>
                scheduledRoomIDs.has(item.room)
              )
              .filter(item =>
                !isNoData(item.attributes[ROOM_FIELD])
              )
              .map(item =>
                String(item.attributes[ROOM_FIELD])
              )
          )
        )

        if (activeCategory.value === UNKNOWN) {

          if (
            teachingPeriod &&
            coveredRoomValues.length > 0
          ) {

            conditions.push(
              '(' +
              ROOM_FIELD + ' IS NULL OR ' +
              ROOM_FIELD + ' NOT IN (' +
              coveredRoomValues
                .map(sqlValue)
                .join(', ') +
              '))'
            )
          }

        } else {

          const matchingRooms =
            coveredRoomValues.filter(rawRoom =>
              occupancyByRoom.get(
                normalizeRoom(rawRoom)
              ) === activeCategory.value
            )

          if (matchingRooms.length > 0) {

            conditions.push(
              ROOM_FIELD +
              ' IN (' +
              matchingRooms
                .map(sqlValue)
                .join(', ') +
              ')'
            )

          } else {

            conditions.push('1=0')
          }
        }

      } else if (analysis && activeCategory) {

        // Other analysis category filters.

        if (activeCategory.isNoData) {

          const blankValues = Array.from(
            new Set(
              locations
                .map(item =>
                  item.attributes[analysis]
                )
                .filter(value =>
                  value !== null &&
                  value !== undefined &&
                  String(value).trim() === ''
                )
                .map(value => String(value))
            )
          )

          const missingConditions = [
            analysis + ' IS NULL'
          ]

          if (blankValues.length > 0) {

            missingConditions.push(
              analysis +
              ' IN (' +
              blankValues
                .map(sqlValue)
                .join(', ') +
              ')'
            )
          }

          conditions.push(
            '(' +
            missingConditions.join(' OR ') +
            ')'
          )

        } else {

          conditions.push(
            analysis +
            ' = ' +
            sqlValue(activeCategory.value)
          )
        }
      }

      const expression =
        conditions.join(' AND ') || ''

      // NEW: Remember the required filter.

      activeFilterRef.current = expression

      if (
        (campusLayer.definitionExpression || '') !==
        expression
      ) {

        campusLayer.definitionExpression =
          expression
      }

    } catch (err) {

      setFilterError(String(err))
    }

  }, [
    campusLayer,
    building,
    floor,
    analysis,
    activeCategory,
    locations,
    occupancyByRoom,
    teachingPeriod
  ])

  // ========================================
  // 23. PROTECT ACTIVE FILTERS
  // ========================================

  React.useEffect(() => {

    if (!campusLayer) return

    let disposed = false
    let restoring = false
    let restoreTimer: number | null = null

    const restoreActiveFilter = () => {

      if (disposed || restoring) return

      const expectedExpression =
        activeFilterRef.current

      if (expectedExpression === null) return

      const currentExpression =
        campusLayer.definitionExpression || ''

      if (
        currentExpression === expectedExpression
      ) {
        return
      }

      restoring = true

      try {

        console.log(
          '[ETS] Unexpected filter change detected:',
          currentExpression
        )

        console.log(
          '[ETS] Restoring active filter:',
          expectedExpression
        )

        campusLayer.definitionExpression =
          expectedExpression

      } catch (err) {

        setFilterError(
          'Filter restoration error: ' + String(err)
        )

      } finally {

        restoring = false
      }
    }

    // Watch for unexpected changes to the
    // scene layer definition expression.

    const filterWatcher = reactiveUtils.watch(

      () => campusLayer.definitionExpression,

      () => {

        if (disposed || restoring) return

        const expectedExpression =
          activeFilterRef.current

        if (
          expectedExpression === null ||
          (campusLayer.definitionExpression || '') ===
            expectedExpression
        ) {
          return
        }

        if (restoreTimer !== null) {
          window.clearTimeout(restoreTimer)
        }

        restoreTimer = window.setTimeout(() => {

          restoreTimer = null

          restoreActiveFilter()

        }, 50)
      }
    )

    return () => {

      disposed = true

      filterWatcher.remove()

      if (restoreTimer !== null) {
        window.clearTimeout(restoreTimer)
      }
    }

  }, [campusLayer])

  // ========================================
  // 24. CURRENT COURSE POP-UP
  // ========================================

  React.useEffect(() => {

    if (!campusLayer) return

    setPopupError('')

    try {

      const scheduleContent =
        new CustomContent({

          outFields: [
            ROOM_FIELD,
            BUILDING_FIELD,
            FLOOR_FIELD
          ],

          creator: (event: any) => {

            const attributes =
              event?.graphic?.attributes || {}

            const room = normalizeRoom(
              attributes[ROOM_FIELD]
            )

            const currentTime =
              campusTimeRef.current

            const status =
              getOccupancyStatus(room, currentTime)

            const currentCourses =
              getCurrentCourses(room, currentTime)

            const container =
              document.createElement('div')

            container.style.padding = '8px'
            container.style.fontSize = '13px'

            const addLine = (
              label: string,
              value: any,
              parent: HTMLElement = container
            ) => {

              const line =
                document.createElement('div')

              line.style.marginBottom = '7px'

              const bold =
                document.createElement('strong')

              bold.textContent = label + ': '

              line.appendChild(bold)

              line.appendChild(
                document.createTextNode(
                  String(value ?? 'Not specified')
                )
              )

              parent.appendChild(line)
            }

            const heading =
              document.createElement('h4')

            heading.textContent =
              'Current scheduled occupancy'

            container.appendChild(heading)

            addLine('Room', room)

            addLine(
              'Building',
              attributes[BUILDING_FIELD]
            )

            addLine(
              'Floor',
              attributes[FLOOR_FIELD]
            )

            addLine(
              'Schedule time',
              `${currentTime.date} ${currentTime.time}`
            )

            const statusBox =
              document.createElement('div')

            statusBox.textContent = status

            statusBox.style.backgroundColor =
              OCCUPANCY_COLORS[status]

            statusBox.style.padding = '10px'
            statusBox.style.borderRadius = '5px'
            statusBox.style.fontWeight = 'bold'
            statusBox.style.color = '#222222'
            statusBox.style.marginBottom = '12px'

            container.appendChild(statusBox)

            if (currentCourses.length > 0) {

              currentCourses.forEach((course, index) => {

                const courseBox =
                  document.createElement('div')

                courseBox.style.border =
                  '1px solid #dddddd'

                courseBox.style.borderRadius = '5px'
                courseBox.style.padding = '10px'
                courseBox.style.marginBottom = '10px'

                const title =
                  document.createElement('h5')

                title.textContent =
                  `Course ${index + 1}: ${course.course}`

                courseBox.appendChild(title)

                addLine(
                  'Course title',
                  course.courseTitle,
                  courseBox
                )

                addLine(
                  'Instructor',
                  course.enseignant,
                  courseBox
                )

                addLine(
                  'Group',
                  course.groupe,
                  courseBox
                )

                addLine(
                  'Activity',
                  course.activite,
                  courseBox
                )

                addLine(
                  'Day',
                  course.day,
                  courseBox
                )

                addLine(
                  'Start',
                  course.start,
                  courseBox
                )

                addLine(
                  'End',
                  course.end,
                  courseBox
                )

                if (course.date) {

                  addLine(
                    'Specific date',
                    course.date,
                    courseBox
                  )
                }

                container.appendChild(courseBox)
              })

            } else {

              const message =
                document.createElement('p')

              message.textContent =
                status === UNKNOWN
                  ? 'Schedule information is unavailable for this room or date.'
                  : 'No course is currently scheduled in this room.'

              container.appendChild(message)
            }

            const note =
              document.createElement('p')

            note.style.fontSize = '11px'
            note.style.color = '#666666'

            note.textContent =
              'Based on the course schedule, not actual physical occupancy.'

            container.appendChild(note)

            return container
          }
        })

      const popup =
        originalPopup.current
          ? originalPopup.current.clone()
          : new PopupTemplate({
              title: 'Room {' + ROOM_FIELD + '}',
              content: []
            })

      const existingContent =
        Array.isArray(popup.content)
          ? popup.content
          : typeof popup.content === 'string'
            ? [{
                type: 'text',
                text: popup.content
              }]
            : []

      popup.content = [
        scheduleContent,
        ...existingContent
      ]

      popup.outFields = ['*']

      campusLayer.popupTemplate = popup
      campusLayer.popupEnabled = true

    } catch (err) {

      setPopupError(String(err))
    }

  }, [campusLayer])

  // ========================================
  // 25. INTERACTION FUNCTIONS
  // ========================================

  const toggleCategory = (key: string) => {

    setSelectedCategory(previous =>
      previous === key ? null : key
    )
  }

  const resetFilters = () => {

    setBuilding([])
    setFloor([])
    setSelectedCategory(null)
  }

  // ========================================
  // 26. INTERFACE STYLES
  // ========================================

  const checkboxContainerStyle: React.CSSProperties = {
    border: '1px solid #d5d5d5',
    borderRadius: '5px',
    padding: '10px',
    maxHeight: '180px',
    overflowY: 'auto',
    backgroundColor: '#ffffff'
  }

  const checkboxStyle: React.CSSProperties = {
    display: 'block',
    marginBottom: '7px',
    cursor: 'pointer'
  }

  const summaryStyle: React.CSSProperties = {
    fontSize: '12px',
    color: '#666666',
    marginTop: '6px',
    marginBottom: '15px'
  }

  const selectStyle: React.CSSProperties = {
    width: '100%',
    padding: '9px',
    borderRadius: '5px',
    border: '1px solid #cccccc',
    marginBottom: '15px'
  }

  const buttonStyle: React.CSSProperties = {
    width: '100%',
    padding: '10px',
    backgroundColor: '#0079c1',
    color: '#ffffff',
    border: 'none',
    borderRadius: '5px',
    cursor: 'pointer',
    marginBottom: '15px'
  }

  // ========================================
  // 27. WIDGET INTERFACE
  // ========================================

  return (

    <div style={{
      width: '100%',
      height: '100%',
      overflowY: 'auto',
      padding: '15px',
      boxSizing: 'border-box',
      backgroundColor: '#ffffff',
      color: '#333333'
    }}>

      <h3>ETS Space Analysis</h3>

      {props.useMapWidgetIds?.length > 0 && (

        <JimuMapViewComponent
          useMapWidgetId={
            props.useMapWidgetIds[0]
          }
          onActiveViewChange={
            setJimuMapView
          }
        />
      )}

      {!props.useMapWidgetIds?.length && (

        <p style={{ color: '#b36b00' }}>
          Please connect this widget to a Map widget.
        </p>
      )}

      {loading && (
        <p>Loading campus information...</p>
      )}

      {error && (
        <p style={{ color: 'red' }}>
          {error}
        </p>
      )}

      {campusLayer && !loading && !error && (

        <>

          {/* CURRENT DATE AND TIME */}

          <div style={{
            padding: '12px',
            backgroundColor: '#f0f5fa',
            borderRadius: '6px',
            marginBottom: '15px'
          }}>

            <div style={{
              fontSize: '12px',
              color: testMode
                ? '#b36b00'
                : '#27834a',
              fontWeight: 'bold'
            }}>

              {testMode
                ? 'TEST MODE — Simulated schedule time'
                : 'LIVE — Automatic updates every minute'
              }

            </div>

            <div style={{
              fontSize: '24px',
              fontWeight: 'bold',
              color: '#0079c1',
              marginTop: '5px'
            }}>

              {campusTime.time}

            </div>

            <div>
              {campusTime.day}
              {' — '}
              {campusTime.date}
            </div>

            <div style={{
              fontSize: '11px',
              color: '#666666'
            }}>
              Montréal local time
            </div>

            <label style={{
              display: 'block',
              marginTop: '12px'
            }}>

              <input
                type="checkbox"
                checked={testMode}
                onChange={event => {
                  setTestMode(event.target.checked)
                  setSelectedCategory(null)
                }}
              />

              {' '}Use test date and time

            </label>

            {testMode && (

              <div style={{ marginTop: '10px' }}>

                <label>Test date</label>

                <input
                  type="date"
                  value={testDate}
                  style={selectStyle}
                  onChange={event => {

                    if (event.target.value) {
                      setTestDate(event.target.value)
                    }

                    setSelectedCategory(null)
                  }}
                />

                <label>Test time</label>

                <input
                  type="time"
                  value={testTime}
                  style={selectStyle}
                  onChange={event => {

                    if (event.target.value) {
                      setTestTime(event.target.value)
                    }

                    setSelectedCategory(null)
                  }}
                />

              </div>
            )}

            {!teachingPeriod && (

              <p style={{
                color: '#b36b00',
                fontSize: '12px',
                marginTop: '10px'
              }}>

                Outside the configured teaching period.
                Occupancy is unknown.

              </p>
            )}

          </div>

          {/* BUILDING SELECTOR */}

          <h5>Buildings</h5>

          <div style={checkboxContainerStyle}>

            <label style={checkboxStyle}>

              <input
                type="checkbox"
                checked={building.length === 0}
                onChange={() => {
                  setBuilding([])
                  setFloor([])
                  setSelectedCategory(null)
                }}
              />

              {' '}All buildings

            </label>

            {buildings.map(item => (

              <label
                key={item}
                style={checkboxStyle}
              >

                <input
                  type="checkbox"
                  checked={building.includes(item)}
                  onChange={event => {

                    const checked =
                      event.target.checked

                    setBuilding(previous =>
                      checked
                        ? [...previous, item]
                        : previous.filter(
                            value => value !== item
                          )
                    )

                    setFloor([])
                    setSelectedCategory(null)
                  }}
                />

                {' '}{item}

              </label>
            ))}

          </div>

          <div style={summaryStyle}>

            {building.length === 0
              ? 'All buildings selected'
              : `${building.length} building(s) selected`
            }

          </div>

          {/* FLOOR SELECTOR */}

          <h5>Floors</h5>

          <div style={checkboxContainerStyle}>

            <label style={checkboxStyle}>

              <input
                type="checkbox"
                checked={floor.length === 0}
                onChange={() => {
                  setFloor([])
                  setSelectedCategory(null)
                }}
              />

              {' '}All floors

            </label>

            {floors.map(item => (

              <label
                key={item}
                style={checkboxStyle}
              >

                <input
                  type="checkbox"
                  checked={floor.includes(item)}
                  onChange={event => {

                    const checked =
                      event.target.checked

                    setFloor(previous =>
                      checked
                        ? [...previous, item]
                        : previous.filter(
                            value => value !== item
                          )
                    )

                    setSelectedCategory(null)
                  }}
                />

                {' '}{item}

              </label>
            ))}

          </div>

          <div style={summaryStyle}>

            {floor.length === 0
              ? 'All floors selected'
              : `${floor.length} floor(s) selected`
            }

          </div>

          {/* ANALYSIS TYPE SELECTOR */}

          <h5>Analysis type</h5>

          <select
            value={analysis}
            style={selectStyle}
            onChange={event => {
              setAnalysis(event.target.value)
              setSelectedCategory(null)
            }}
          >

            {ANALYSIS_OPTIONS.map(option => (

              <option
                key={option.field}
                value={option.field}
              >
                {option.label}
              </option>
            ))}

          </select>

          {rendererError && (
            <p style={{ color: 'red' }}>
              {rendererError}
            </p>
          )}

          {filterError && (
            <p style={{ color: 'red' }}>
              {filterError}
            </p>
          )}

          {popupError && (
            <p style={{ color: 'red' }}>
              Pop-up error: {popupError}
            </p>
          )}

          <button
            style={buttonStyle}
            onClick={resetFilters}
          >
            Reset filters
          </button>

          {/* OCCUPANCY SUMMARY */}

          {analysis === OCCUPANCY_FIELD && (

            <div style={{
              border: '1px solid #dddddd',
              borderRadius: '6px',
              padding: '12px',
              marginBottom: '15px'
            }}>

              <h4>Scheduled Occupancy</h4>

              <div style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '10px'
              }}>

                <div style={{
                  padding: '12px',
                  backgroundColor: '#FCE8E8',
                  borderRadius: '6px',
                  textAlign: 'center'
                }}>

                  <div style={{
                    fontSize: '30px',
                    fontWeight: 'bold',
                    color: '#C94C4C'
                  }}>
                    {occupancySummary.occupied}
                  </div>

                  <div style={{ fontSize: '12px' }}>
                    Scheduled occupied
                  </div>

                </div>

                <div style={{
                  padding: '12px',
                  backgroundColor: '#E8F5E9',
                  borderRadius: '6px',
                  textAlign: 'center'
                }}>

                  <div style={{
                    fontSize: '30px',
                    fontWeight: 'bold',
                    color: '#388E3C'
                  }}>
                    {occupancySummary.available}
                  </div>

                  <div style={{ fontSize: '12px' }}>
                    No scheduled course
                  </div>

                </div>

              </div>

              <div style={{
                marginTop: '15px',
                textAlign: 'center'
              }}>

                <div style={{
                  fontSize: '28px',
                  fontWeight: 'bold',
                  color: '#0079c1'
                }}>

                  {occupancySummary.rate === null
                    ? 'N/A'
                    : `${occupancySummary.rate.toFixed(1)}%`
                  }

                </div>

                <strong>
                  Scheduled occupancy rate
                </strong>

                <div style={{
                  fontSize: '12px',
                  color: '#666666'
                }}>

                  {occupancySummary.total}
                  {' '}unique rooms with known schedule status

                </div>

                {occupancySummary.unknown > 0 && (

                  <div style={{
                    fontSize: '12px',
                    color: '#666666'
                  }}>

                    {occupancySummary.unknown}
                    {' '}covered rooms with unknown status

                  </div>
                )}

              </div>

            </div>
          )}

          {/* SPACE COUNT */}

          <div style={{
            padding: '12px',
            backgroundColor: '#f4f6f8',
            borderRadius: '5px',
            marginBottom: '15px'
          }}>

            <strong>
              Matching space records:
            </strong>

            <div style={{
              fontSize: '26px',
              color: '#0079c1',
              fontWeight: 'bold'
            }}>

              {spaceCount.toLocaleString()}

            </div>

            {activeCategory && (

              <p style={{ marginBottom: 0 }}>

                Selected category:
                {' '}{activeCategory.value}

                <br/>

                Records:
                {' '}{activeCategory.count}

              </p>
            )}

          </div>

          {/* INTERACTIVE PIE CHART */}

          {analysis &&
            !rendererError &&
            pieData.length > 0 && (

              <div style={{
                borderTop: '1px solid #dddddd',
                paddingTop: '15px'
              }}>

                <h4>Space distribution</h4>

                <p style={{
                  fontSize: '13px',
                  color: '#666666'
                }}>

                  {ANALYSIS_OPTIONS.find(
                    option => option.field === analysis
                  )?.label}

                </p>

                {analysis === OCCUPANCY_FIELD && (

                  <p style={{
                    fontSize: '11px',
                    color: '#666666'
                  }}>

                    Chart counts model space records,
                    including spaces without schedule coverage.

                  </p>
                )}

                <svg
                  viewBox="0 0 200 200"
                  style={{
                    width: '100%',
                    maxWidth: '280px',
                    display: 'block',
                    margin: 'auto'
                  }}
                >

                  {pieData.map(item => {

                    const opacity =
                      selectedCategory === null ||
                      selectedCategory === item.key
                        ? 1
                        : 0.25

                    if (pieData.length === 1) {

                      return (

                        <circle
                          key={item.key}
                          cx={100}
                          cy={100}
                          r={90}
                          fill={item.color}
                          opacity={opacity}
                          style={{
                            cursor: 'pointer'
                          }}
                          onClick={() =>
                            toggleCategory(item.key)
                          }
                        >

                          <title>

                            {item.value}
                            {' — '}
                            {item.count}
                            {' ('}
                            {item.percentage.toFixed(1)}%
                            {')'}

                          </title>

                        </circle>
                      )
                    }

                    return (

                      <path
                        key={item.key}
                        d={createPieSlice(
                          item.startAngle,
                          item.endAngle
                        )}
                        fill={item.color}
                        opacity={opacity}
                        stroke="#ffffff"
                        strokeWidth={1}
                        style={{
                          cursor: 'pointer'
                        }}
                        onClick={() =>
                          toggleCategory(item.key)
                        }
                      >

                        <title>

                          {item.value}
                          {' — '}
                          {item.count}
                          {' ('}
                          {item.percentage.toFixed(1)}%
                          {')'}

                        </title>

                      </path>
                    )
                  })}

                </svg>

                {/* PIE CHART LEGEND */}

                <div style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 50px 60px',
                  gap: '6px',
                  fontWeight: 'bold',
                  fontSize: '12px',
                  marginTop: '15px',
                  padding: '7px',
                  borderBottom: '1px solid #cccccc'
                }}>

                  <span>Category</span>

                  <span style={{ textAlign: 'right' }}>
                    Count
                  </span>

                  <span style={{ textAlign: 'right' }}>
                    %
                  </span>

                </div>

                <div style={{
                  maxHeight: '300px',
                  overflowY: 'auto'
                }}>

                  {pieData.map(item => (

                    <button
                      key={item.key}
                      aria-pressed={
                        selectedCategory === item.key
                      }
                      onClick={() =>
                        toggleCategory(item.key)
                      }
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 50px 60px',
                        gap: '6px',
                        width: '100%',
                        alignItems: 'center',
                        padding: '8px',
                        border: 'none',
                        borderBottom: '1px solid #eeeeee',
                        backgroundColor:
                          selectedCategory === item.key
                            ? '#e3f1fb'
                            : '#ffffff',
                        cursor: 'pointer',
                        textAlign: 'left',
                        fontSize: '12px'
                      }}
                    >

                      <span style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '7px'
                      }}>

                        <span style={{
                          width: '12px',
                          height: '12px',
                          minWidth: '12px',
                          backgroundColor: item.color,
                          borderRadius: '2px'
                        }}/>

                        <span>
                          {item.value}
                        </span>

                      </span>

                      <span style={{
                        textAlign: 'right'
                      }}>
                        {item.count}
                      </span>

                      <span style={{
                        textAlign: 'right'
                      }}>
                        {item.percentage.toFixed(1)}%
                      </span>

                    </button>
                  ))}

                </div>

                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontWeight: 'bold',
                  padding: '10px 5px'
                }}>

                  <span>Total</span>

                  <span>
                    {spaceCount.toLocaleString()}
                  </span>

                  <span>100%</span>

                </div>

                {selectedCategory !== null && (

                  <button
                    style={buttonStyle}
                    onClick={() =>
                      setSelectedCategory(null)
                    }
                  >
                    Clear category selection
                  </button>
                )}

              </div>
            )}

          {analysis &&
            !rendererError &&
            pieData.length === 0 && (

              <p>
                No spaces match the selected filters.
              </p>
            )}

        </>
      )}

    </div>
  )
}

export default Widget
