const express = require('express')
const fetch = require('node-fetch')
const app = express()
const PORT = process.env.PORT || 3000

app.use(express.json())

app.use(function(req, res, next) {
  res.header('Access-Control-Allow-Origin', '*')
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.header('Access-Control-Allow-Headers', 'Content-Type')
  if (req.method === 'OPTIONS') return res.sendStatus(200)
  next()
})

const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  'Referer': 'https://www.google.com/'
}

app.get('/sheet', async function(req, res) {
  try {
    const { id, tab } = req.query
    if (!id || !tab) return res.status(400).json({ ok: false, error: 'Missing id or tab' })
    const url = 'https://docs.google.com/spreadsheets/d/' + id + '/gviz/tq?tqx=out:json&sheet=' + encodeURIComponent(tab)
    const response = await fetch(url)
    const text = await response.text()
    const clean = text.replace('/*O_o*/', '').replace('google.visualization.Query.setResponse(', '').slice(0, -2)
    const json = JSON.parse(clean)
    const cols = json.table.cols.map(function(c) { return c.label })
    const rows = json.table.rows.map(function(r, rowIndex) {
      var obj = { _rowIndex: rowIndex + 2 }
      r.c.forEach(function(cell, i) { obj[cols[i]] = cell ? (cell.v !== null ? cell.v : '') : '' })
      return obj
    })
    res.json({ ok: true, data: rows })
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message })
  }
})

app.get('/image', async function(req, res) {
  try {
    const { url } = req.query
    if (!url) return res.status(400).json({ ok: false, error: 'Missing url' })
    const response = await fetch(url, {
      headers: BROWSER_HEADERS,
      redirect: 'follow'
    })
    if (!response.ok) return res.status(500).json({ ok: false, error: 'Image fetch failed: ' + response.status })
    const buffer = await response.buffer()
    const base64 = buffer.toString('base64')
    const mimeType = response.headers.get('content-type') || 'image/jpeg'
    res.json({ ok: true, base64: base64, mimeType: mimeType })
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message })
  }
})

app.post('/update', async function(req, res) {
  try {
    const { sheetId, tabName, chave, fields } = req.body
    if (!sheetId || !tabName || !chave || !fields) {
      return res.status(400).json({ ok: false, error: 'Missing required fields' })
    }
    const url = 'https://docs.google.com/spreadsheets/d/' + sheetId + '/gviz/tq?tqx=out:json&sheet=' + encodeURIComponent(tabName)
    const response = await fetch(url)
    const text = await response.text()
    const clean = text.replace('/*O_o*/', '').replace('google.visualization.Query.setResponse(', '').slice(0, -2)
    const json = JSON.parse(clean)
    const cols = json.table.cols.map(function(c) { return c.label })
    const chaveColIndex = cols.findIndex(function(c) { return c.toLowerCase() === 'chave' })
    if (chaveColIndex === -1) return res.status(400).json({ ok: false, error: 'Chave column not found' })
    var rowIndex = -1
    for (var i = 0; i < json.table.rows.length; i++) {
      var cell = json.table.rows[i].c[chaveColIndex]
      if (cell && String(cell.v) === String(chave)) { rowIndex = i + 2; break }
    }
    if (rowIndex === -1) return res.status(404).json({ ok: false, error: 'Row not found for Chave: ' + chave })
    var updates = []
    Object.keys(fields).forEach(function(key) {
      var colIndex = cols.findIndex(function(c) { return c.toLowerCase() === key.toLowerCase() })
      if (colIndex !== -1) {
        var colLetter = String.fromCharCode(65 + colIndex)
        updates.push({ range: tabName + '!' + colLetter + rowIndex, values: [[fields[key]]] })
      }
    })
    res.json({ ok: true, updated: updates.length, note: 'Write-back requires Google Service Account setup' })
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message })
  }
})

app.get('/', function(req, res) {
  res.json({ ok: true, message: 'Sheets Proxy running' })
})

app.listen(PORT, function() {
  console.log('Server running on port ' + PORT)
})
