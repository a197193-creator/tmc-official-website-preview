export const sampleSections = [
  {
    id: 'research', title: 'Research Subprojects',
    columns: ['Project', 'Current participants', 'Target participants'],
    rows: [['Kajian asas kesihatan komuniti', 10, 20], ['Kajian tidur dan rutin harian', 7, 12],
      ['Kajian pemakanan demo', 34, 60], ['Kajian aktiviti demo', 27, 45],
      ['Kajian kesejahteraan demo', 41, 70], ['Kajian penuaan demo', 19, 35],
      ['Indeks lawatan saringan', 22, 38], ['Kajian mobiliti harian', 31, 49],
      ['Penyelarasan pemeriksaan kesihatan', 18, 35], ['Kajian bahan pendidikan kesihatan', 42, 76],
      ['Rekod susulan komuniti', 9, 19], ['Kajian akses kemudahan komuniti', 37, 65]],
  },
  {
    id: 'recruitment', title: 'Recruitment', source: true,
    columns: ['Period', 'Recruited'],
    rows: [['Example week 1', 8], ['Example week 2', 12], ['Example week 3', 6]],
  },
  {
    id: 'ifobt', title: 'iFOBT',
    columns: ['Period', 'Test count'],
    rows: [['Example January', 5], ['Example February', 9]],
  },
  {
    id: 'retina', title: 'Retina',
    columns: ['Period', 'Scan count'],
    rows: [['Example January', 9], ['Example February', 7]],
  },
  {
    id: 'dexa', title: 'DEXA',
    columns: ['Period', 'Scan count'],
    rows: [['Example January', 3], ['Example February', 5]],
  },
];
