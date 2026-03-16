const express = require('express')
const fetch = require('node-fetch')
const app = express()
const PORT = process.env.PORT || 3000

app.use(express.json())

// Allow all CORS
app.use(function(req, res, next) {
  res.header('Access-Control-Allow-Origin', '*')
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.header('Access-Control-Allow-Headers', 'Content-Type')
  if (req.method === 'OPTIONS') return res.sendStatus(200)
  next()
})

// GET /sheet?id=SHEET_ID&tab=TAB_NAME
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

// GET /image?url=IMAGE_URL
app.get('/image', async function(req, res) {
  try {
    const { url } = req.query
    if (!url) return res.status(400).json({ ok: false, error: 'Missing url' })
    const response = await fetch(url)
    const buffer = await response.buffer()
    const base64 = buffer.toString('base64')
    const mimeType = response.headers.get('content-type') || 'image/jpeg'
    res.json({ ok: true, base64: base64, mimeType: mimeType })
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message })
  }
})

// POST /update - write fields back to Google Sheets
app.post('/update', async function(req, res) {
  try {
    const { sheetId, tabName, chave, fields, serviceAccount } = req.body
    if (!sheetId || !tabName || !chave || !fields || !serviceAccount) {
      return res.status(400).json({ ok: false, error: 'Missing required fields' })
    }

    const { google } = require('googleapis')
    const auth = new google.auth.GoogleAuth({
      credentials: serviceAccount,
      scopes: ['https://www.googleapis.com/auth/spreadsheets']
    })
    const sheets = google.sheets({ version: 'v4', auth })

    // Get sheet data to find the row
    const getRes = await sheets.spreadsheets.values.get({
      spreadsheetId: sheetId,
      range: tabName
    })
    const rows = getRes.data.values
    const headers = rows[0]
    const chaveCol = headers.indexOf('Chave')

    // Find the row index
    var rowIndex = -1
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][chaveCol]) === String(chave)) {
        rowIndex = i + 1 // 1-based
        break
      }
    }
    if (rowIndex === -1) return res.status(404).json({ ok: false, error: 'Row not found for Chave: ' + chave })

    // Update each field
    var updates = []
    Object.keys(fields).forEach(function(key) {
      var colIndex = headers.indexOf(key)
      if (colIndex !== -1) {
        var colLetter = String.fromCharCode(65 + colIndex)
        updates.push({
          range: tabName + '!' + colLetter + rowIndex,
          values: [[fields[key]]]
        })
      }
    })

    if (updates.length > 0) {
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId: sheetId,
        requestBody: {
          valueInputOption: 'RAW',
          data: updates
        }
      })
    }

    res.json({ ok: true, updated: updates.length })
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
