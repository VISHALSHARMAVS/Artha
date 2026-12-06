process.env.NODE_ENV = 'test';
process.env.PORT = '3001';
process.env.DATABASE_URL = '';

const { default: app } = await import('../src/server.js');

app.listen(Number(process.env.PORT), () => {
  console.log(`Artha UI test API listening on http://localhost:${process.env.PORT}`);
});
