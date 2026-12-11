const descriptions = [
  'Contoh pengumpulan maklumat asas melalui lawatan berkala, soal selidik gaya hidup dan ukuran kesihatan. Ringkasan ini menunjukkan cara rekod projek dan subprojek dipaparkan dalam indeks.',
  'Kajian contoh yang menyemak perubahan corak tidur dan rutin harian selama enam bulan. Peserta demo melengkapkan diari tidur, penilaian kesejahteraan dan lawatan susulan, dengan dokumen kajian diatur mengikut fasa.',
  'Ringkasan contoh bagi kajian tabiat pemakanan dan akses kepada makanan sihat. Maklumat tinjauan disusun mengikut tahun, kumpulan umur dan lokasi demonstrasi.',
  'Projek demonstrasi yang menghubungkan rekod aktiviti harian dengan ukuran kecergasan. Rekod penilaian awal dan penilaian susulan disemak dalam jadual berasingan.',
  'Contoh kajian kesejahteraan komuniti menggunakan soal selidik berkala dan sesi maklum balas. Ringkasan projek menunjukkan liputan, kaedah pengumpulan dan status dokumen.',
  'Kajian contoh tentang penuaan sihat dan aktiviti sosial. Modul demo merangkumi pengambilan awal, jadual lawatan dan pelaporan hasil umum.',
  'Demonstrasi penjejakan lawatan saringan dengan jadual bagi sesi pertama, kehadiran dan susulan. Dokumen contoh disusun untuk memudahkan semakan dan carian.',
  'Kajian contoh mengenai corak pergerakan dan perubahan rutin mingguan. Halaman indeks memautkan ringkasan, jadual kerja dan rekod semakan kepada projek ini.',
  'Contoh penyelarasan jadual pemeriksaan kesihatan antara lokasi demo, termasuk semakan kualiti data dan penyediaan laporan berkala.',
  'Projek contoh yang membandingkan penggunaan bahan pendidikan kesihatan di beberapa lokasi. Rekod demo menunjukkan dokumen rancangan, semakan dan ringkasan penggunaan.',
  'Ringkasan demonstrasi susulan kesihatan dengan jadual lawatan, laporan ringkas dan daftar dokumen.',
  'Kajian contoh tentang akses kemudahan komuniti dan penggunaan ruang rekreasi. Rekod disusun mengikut fasa dan tahun kajian.',
];

export function researchSamples(rows) {
  return rows.map(([name, count, target], index) => ({
    name: name || 'Projek tanpa tajuk',
    count,
    target,
    description: descriptions[index] ?? 'Rekod projek contoh dengan ringkasan dan angka peserta daripada editor demo.',
    year: 2024 + index % 3,
    id: 'DEMO-' + (index + 1),
    children: index % 4 === 3 ? [] : ['Lawatan awal', 'Semakan susulan', 'Ringkasan rekod'].slice(0, 2 + index % 2),
  }));
}
