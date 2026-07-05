/**
 * Smart Virtual Queue — Demo Data Seeder
 * Run this in the browser console to populate queues with test data.
 *
 * Usage: Open index.html, paste this in browser console, press Enter.
 */

(function seedDemoData() {
  const names = [
    'Aarav', 'Priya', 'Rahul', 'Sneha', 'Vikram', 'Ananya',
    'Rohan', 'Kavya', 'Arjun', 'Deepa', 'Karthik', 'Meera',
    'John', 'Sara', 'Alex', 'Riya', 'Dev', 'Zara'
  ];

  const counters = ['opd-1', 'admin-1', 'print-1'];

  counters.forEach(counterId => {
    // Add 4–7 people to each queue
    const count = 4 + Math.floor(Math.random() * 4);
    for (let i = 0; i < count; i++) {
      const name = names[Math.floor(Math.random() * names.length)];
      QM.joinQueue(counterId, name);
    }

    // Call next for the first one (start serving)
    QM.callNext(counterId);
  });

  console.log('[SVQ Demo] Queues seeded! Refresh the page to see the data.');
  alert('✅ Demo data seeded! All 3 queues now have people waiting.\n\nRefresh the page if needed.');
})();
