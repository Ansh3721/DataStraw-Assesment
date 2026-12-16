function sendData(res, data, status = 200) {
  return res.status(status).json({ data });
}

function sendPage(res, page, status = 200) {
  const { items, total, pageNumber, pageSize } = page;
  return res.status(status).json({
    data: items,
    meta: {
      page: pageNumber,
      pageSize,
      total,
      pageCount: Math.ceil(total / pageSize),
    },
  });
}

module.exports = { sendData, sendPage };
