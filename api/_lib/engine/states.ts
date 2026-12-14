/**
 * U.S. states, DC and territories with their bounding boxes [west, south, east, north] in WGS 84, computed from
 * Census TIGERweb State_County/MapServer/0 (retrieved 2026-12-14, generalized 0.05°). Alaska is limited to its
 * western-hemisphere part (the Aleutians west of 180° are left out). Used to sweep discovery searches state by state.
 */
export interface UsState { abbr: string; name: string; fips: string; bbox: [number, number, number, number] }
export const US_STATES: UsState[] = [
  { abbr: "AK", name: "Alaska", fips: "02", bbox: [-179.23, 51.18, -129.97, 71.43] },
  { abbr: "AL", name: "Alabama", fips: "01", bbox: [-88.47, 30.16, -84.89, 35.01] },
  { abbr: "AR", name: "Arkansas", fips: "05", bbox: [-94.62, 33, -89.64, 36.5] },
  { abbr: "AS", name: "American Samoa", fips: "60", bbox: [-171.14, -14.6, -168.1, -11] },
  { abbr: "AZ", name: "Arizona", fips: "04", bbox: [-114.81, 31.33, -109.05, 37] },
  { abbr: "CA", name: "California", fips: "06", bbox: [-124.48, 32.53, -114.13, 42] },
  { abbr: "CO", name: "Colorado", fips: "08", bbox: [-109.05, 36.99, -102.04, 41] },
  { abbr: "CT", name: "Connecticut", fips: "09", bbox: [-73.73, 40.98, -71.8, 42.05] },
  { abbr: "DC", name: "District of Columbia", fips: "11", bbox: [-77.12, 38.79, -76.91, 39] },
  { abbr: "DE", name: "Delaware", fips: "10", bbox: [-75.79, 38.45, -74.99, 39.83] },
  { abbr: "FL", name: "Florida", fips: "12", bbox: [-87.63, 24.4, -79.98, 31] },
  { abbr: "GA", name: "Georgia", fips: "13", bbox: [-85.61, 30.36, -80.78, 35] },
  { abbr: "GU", name: "Guam", fips: "66", bbox: [144.56, 13.2, 145, 13.7] },
  { abbr: "HI", name: "Hawaii", fips: "15", bbox: [-178.44, 18.87, -154.76, 28.52] },
  { abbr: "IA", name: "Iowa", fips: "19", bbox: [-96.64, 40.38, -90.17, 43.5] },
  { abbr: "ID", name: "Idaho", fips: "16", bbox: [-117.24, 42, -111.05, 49] },
  { abbr: "IL", name: "Illinois", fips: "17", bbox: [-91.51, 36.98, -87.02, 42.51] },
  { abbr: "IN", name: "Indiana", fips: "18", bbox: [-88.1, 37.77, -84.79, 41.76] },
  { abbr: "KS", name: "Kansas", fips: "20", bbox: [-102.05, 36.99, -94.59, 40] },
  { abbr: "KY", name: "Kentucky", fips: "21", bbox: [-89.57, 36.5, -81.96, 39.15] },
  { abbr: "LA", name: "Louisiana", fips: "22", bbox: [-94.04, 28.86, -88.77, 33.02] },
  { abbr: "MA", name: "Massachusetts", fips: "25", bbox: [-73.51, 41.19, -69.86, 42.89] },
  { abbr: "MD", name: "Maryland", fips: "24", bbox: [-79.48, 37.89, -74.99, 39.72] },
  { abbr: "ME", name: "Maine", fips: "23", bbox: [-71.08, 42.92, -66.9, 47.46] },
  { abbr: "MI", name: "Michigan", fips: "26", bbox: [-90.42, 41.73, -82.12, 48.31] },
  { abbr: "MN", name: "Minnesota", fips: "27", bbox: [-97.24, 43.5, -89.48, 49.38] },
  { abbr: "MO", name: "Missouri", fips: "29", bbox: [-95.77, 36, -89.1, 40.61] },
  { abbr: "MP", name: "Commonwealth of the Northern Mariana Islands", fips: "69", bbox: [144.82, 14.04, 146.15, 20.61] },
  { abbr: "MS", name: "Mississippi", fips: "28", bbox: [-91.65, 30.14, -88.1, 35] },
  { abbr: "MT", name: "Montana", fips: "30", bbox: [-116.05, 44.36, -104.04, 49] },
  { abbr: "NC", name: "North Carolina", fips: "37", bbox: [-84.32, 33.75, -75.41, 36.59] },
  { abbr: "ND", name: "North Dakota", fips: "38", bbox: [-104.05, 45.94, -96.56, 49] },
  { abbr: "NE", name: "Nebraska", fips: "31", bbox: [-104.05, 40, -95.31, 43] },
  { abbr: "NH", name: "New Hampshire", fips: "33", bbox: [-72.56, 42.7, -70.58, 45.31] },
  { abbr: "NJ", name: "New Jersey", fips: "34", bbox: [-75.56, 38.79, -73.89, 41.36] },
  { abbr: "NM", name: "New Mexico", fips: "35", bbox: [-109.05, 31.33, -103, 37] },
  { abbr: "NV", name: "Nevada", fips: "32", bbox: [-120, 35, -114.04, 41.99] },
  { abbr: "NY", name: "New York", fips: "36", bbox: [-79.76, 40.48, -71.79, 45.01] },
  { abbr: "OH", name: "Ohio", fips: "39", bbox: [-84.82, 38.41, -80.52, 42.33] },
  { abbr: "OK", name: "Oklahoma", fips: "40", bbox: [-103, 33.63, -94.43, 37] },
  { abbr: "OR", name: "Oregon", fips: "41", bbox: [-124.7, 42, -116.46, 46.27] },
  { abbr: "PA", name: "Pennsylvania", fips: "42", bbox: [-80.52, 39.72, -74.69, 42.52] },
  { abbr: "PR", name: "Puerto Rico", fips: "72", bbox: [-68, 17.88, -65.17, 18.57] },
  { abbr: "RI", name: "Rhode Island", fips: "44", bbox: [-71.91, 41.11, -71.12, 42.02] },
  { abbr: "SC", name: "South Carolina", fips: "45", bbox: [-83.35, 32, -78.5, 35.22] },
  { abbr: "SD", name: "South Dakota", fips: "46", bbox: [-104.05, 42.49, -96.44, 45.95] },
  { abbr: "TN", name: "Tennessee", fips: "47", bbox: [-90.31, 34.99, -81.65, 36.68] },
  { abbr: "TX", name: "Texas", fips: "48", bbox: [-106.65, 25.84, -93.51, 36.5] },
  { abbr: "UT", name: "Utah", fips: "49", bbox: [-114.05, 37, -109.05, 42] },
  { abbr: "VA", name: "Virginia", fips: "51", bbox: [-83.68, 36.55, -75.17, 39.47] },
  { abbr: "VI", name: "United States Virgin Islands", fips: "78", bbox: [-65.15, 17.63, -64.51, 18.46] },
  { abbr: "VT", name: "Vermont", fips: "50", bbox: [-73.44, 42.73, -71.47, 45.01] },
  { abbr: "WA", name: "Washington", fips: "53", bbox: [-124.81, 45.54, -116.92, 49] },
  { abbr: "WI", name: "Wisconsin", fips: "55", bbox: [-92.88, 42.49, -86.25, 47.31] },
  { abbr: "WV", name: "West Virginia", fips: "54", bbox: [-82.64, 37.2, -77.75, 40.64] },
  { abbr: "WY", name: "Wyoming", fips: "56", bbox: [-111.05, 41, -104.05, 45] },
];
export const STATE_INDEX = new Map(US_STATES.map((s) => [s.abbr, s]));
/** States whose box contains a point (boxes overlap near borders, so a point can be in more than one). */
export const statesAt = (lng: number, lat: number) => US_STATES.filter((s) => lng >= s.bbox[0] && lng <= s.bbox[2] && lat >= s.bbox[1] && lat <= s.bbox[3]).map((s) => s.abbr);
/** States whose box intersects a box. */
export const statesIn = (b: [number, number, number, number]) => US_STATES.filter((s) => b[0] < s.bbox[2] && b[2] > s.bbox[0] && b[1] < s.bbox[3] && b[3] > s.bbox[1]).map((s) => s.abbr);
