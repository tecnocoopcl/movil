export class EspacioForbidden extends Error {
  constructor(message) {
    super(message)
    this.name = 'EspacioForbidden'
    this.status = 403
  }
}

export class EspacioPayloadTooLarge extends Error {
  constructor(message) {
    super(message)
    this.name = 'EspacioPayloadTooLarge'
    this.status = 413
  }
}
