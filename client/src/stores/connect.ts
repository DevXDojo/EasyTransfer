import { defaultIceServers } from '@/const'
import type { IceServer } from '@/types'
import { ref, watch, Ref, onScopeDispose } from 'vue'
import { defineStore, storeToRefs } from 'pinia'
import { useSettingStore } from '@/stores/setting'
import { io, Socket } from 'socket.io-client'
import { PeerConnectionConfig, RTCSessionDescriptionInit } from '@/types'
import { TRANSFER_CONFIG } from '@/config/transferConfig'

export const useConnectStore = defineStore('connect', () => {
  const settingStore = useSettingStore()
  const { maxConnectionNumber, iceServers } = storeToRefs(settingStore)

  const signalServerUrl =
    (process.env.VITE_SIGNAL_SERVER_URL as string | undefined) ||
    'https://signal.ch3nyang.top'
  let socket: Socket | null = null
  const peerConnection: Ref<RTCPeerConnection | null> = ref(null)
  const registered: Ref<boolean> = ref(false)
  const clientId: Ref<string> = ref('LOADING')
  const targetId: Ref<string> = ref('')
  let candidateQueue: RTCIceCandidateInit[] = []
  const isConnectSuccess: Ref<boolean> = ref(false)
  const sendChannels: Ref<RTCDataChannel[]> = ref([])
  const maxBufferedAmount = TRANSFER_CONFIG.maxBufferedAmount
  const channelLimit = ref(maxConnectionNumber.value)
  let reconnectTimer: number | undefined
  let timeout: number | undefined
  let caller = false
  let registeredLimit = 0
  let relay: IceServer | undefined
  let pending: RTCSessionDescriptionInit | undefined
  const request = ref('')
  const problem = ref('')
  const discover = ref(false)
  const nearby = ref<string[]>([])
  watch(discover, on => socket?.emit('discover', on))
  const refresh = window.setInterval(() => {
    if (registered.value) socket?.emit('ice')
  }, 2700000)
  onScopeDispose(() => {
    window.clearInterval(refresh)
    window.clearTimeout(timeout)
    window.clearTimeout(reconnectTimer)
    socket?.disconnect()
  })
  function configuration() {
    const defaults =
      JSON.stringify(iceServers.value) === JSON.stringify(defaultIceServers)
    return defaults && relay ? [...iceServers.value, relay] : iceServers.value
  }

  const isConnecting = ref(false)

  function initializeConnection() {
    if (!socket) {
      socket = io(signalServerUrl)
      handleServerMsg()
    }
    sendChannels.value = []
    candidateQueue = []
    channelLimit.value = maxConnectionNumber.value
    const peerConnectionConfiguration: PeerConnectionConfig = {
      iceServers: configuration(),
    }

    peerConnection.value = new RTCPeerConnection(peerConnectionConfiguration)

    const pc = peerConnection.value
    pc.onconnectionstatechange = () => {
      if (pc !== peerConnection.value) return
      window.clearTimeout(reconnectTimer)
      if (
        pc.connectionState === 'failed' ||
        pc.connectionState === 'disconnected'
      ) {
        reconnectTimer = window.setTimeout(() => {
          if (pc !== peerConnection.value) return
          if (caller && registered.value) {
            pc.restartIce()
            connectTarget()
          } else timeout = window.setTimeout(disconnect, 25000)
        }, 3000)
      }
      if (pc.connectionState === 'connected') {
        window.clearTimeout(timeout)
        isConnecting.value = false
      }
    }
    establishDataChannel()
  }

  async function registerClient() {
    registeredLimit = maxConnectionNumber.value
    socket?.emit('register', registeredLimit)
  }

  function disconnect() {
    if (registered.value) socket?.emit('leave')
    request.value = ''
    pending = undefined
    window.clearTimeout(reconnectTimer)
    window.clearTimeout(timeout)
    const old = peerConnection.value
    peerConnection.value = null
    for (const c of sendChannels.value) {
      c.onclose = null
      c.onerror = null
      c.close()
    }
    old?.close()
    isConnectSuccess.value = false
    isConnecting.value = false
    targetId.value = ''
    caller = false
    if (registered.value && registeredLimit !== maxConnectionNumber.value)
      void registerClient()
    initializeConnection()
  }

  function startTimeout() {
    window.clearTimeout(timeout)
    timeout = window.setTimeout(() => {
      problem.value = 'timeout'
      disconnect()
    }, 30000)
  }

  function connectTarget() {
    if (isConnecting.value) return
    problem.value = ''
    caller = true
    startTimeout()
    isConnecting.value = true

    peerConnection.value
      ?.createOffer()
      .then(offer => peerConnection.value?.setLocalDescription(offer))
      .then(() => {
        socket?.emit(
          'offer',
          peerConnection.value?.localDescription,
          clientId.value,
          targetId.value,
        )
      })
      .catch(disconnect)

    sendIceCandidate()
  }

  function sendIceCandidate() {
    peerConnection.value!.onicecandidate = event => {
      if (event.candidate) {
        socket?.emit('candidate', event.candidate, targetId.value)
      }
    }
  }

  function accept() {
    if (!pending) return
    const sdp = pending
    pending = undefined
    request.value = ''
    peerConnection.value
      ?.setRemoteDescription(new RTCSessionDescription(sdp))
      .then(() => peerConnection.value?.createAnswer())
      .then(answer => peerConnection.value?.setLocalDescription(answer))
      .then(() => {
        socket?.emit(
          'answer',
          peerConnection.value?.localDescription,
          clientId.value,
          targetId.value,
        )
      })
      .then(() => {
        addIceCandidate()
      })
      .catch(disconnect)

    sendIceCandidate()
  }
  function handleServerMsg() {
    socket?.on('ice', (server: IceServer) => {
      if (
        typeof server?.urls !== 'string' ||
        !server.urls.startsWith('turn:') ||
        typeof server.credential !== 'string'
      )
        return
      relay = server
      try {
        peerConnection.value?.setConfiguration({ iceServers: configuration() })
      } catch {
        relay = undefined
      }
    })
    socket?.on('nearby', (ids: string[]) => {
      if (Array.isArray(ids))
        nearby.value = ids
          .filter(id => typeof id === 'string' && id.length === 4)
          .slice(0, 16)
    })
    socket?.on('expired', () => {
      problem.value = 'peer'
      disconnect()
    })
    socket?.on('error', (error: string) => {
      console.error('[ERROR] Signaling failed')
      problem.value = error === 'timeout' ? 'timeout' : 'unavailable'
      if (isConnectSuccess.value) return
      disconnect()
      isConnecting.value = false
      isConnectSuccess.value = false
    })

    socket?.on('success', (id: string) => {
      clientId.value = id
      registered.value = true
      if (discover.value) socket?.emit('discover', true)
    })

    socket?.on('disconnect', () => {
      registered.value = false
      nearby.value = []
      socket?.once?.('connect', registerClient)
    })

    socket?.on(
      'offer',
      (sdp: RTCSessionDescriptionInit, id: string, number: number) => {
        if (isConnectSuccess.value && targetId.value !== id) return
        startTimeout()
        targetId.value = id
        channelLimit.value = Math.min(
          maxConnectionNumber.value,
          Math.max(1, Math.trunc(number) || 1),
        )

        isConnecting.value = true

        problem.value = ''
        pending = sdp
        if (isConnectSuccess.value) accept()
        else request.value = id
      },
    )

    socket?.on(
      'answer',
      (sdp: RTCSessionDescriptionInit, id: string, limit?: number) => {
        if (targetId.value === id) {
          if (limit && Number.isInteger(limit))
            channelLimit.value = Math.max(
              1,
              Math.min(limit, maxConnectionNumber.value),
            )
          peerConnection.value
            ?.setRemoteDescription(new RTCSessionDescription(sdp))
            .then(() => {
              addIceCandidate()
            })
            .catch(disconnect)
        } else {
          console.error('[ERROR] Received answer from unexpected id')
        }
      },
    )

    socket?.on('candidate', (candidate: RTCIceCandidateInit, from?: string) => {
      if (from && from !== targetId.value) return
      if (peerConnection.value?.remoteDescription) {
        peerConnection.value.addIceCandidate(new RTCIceCandidate(candidate))
      } else {
        if (candidateQueue.length < 128) candidateQueue.push(candidate)
      }
    })
  }

  function addIceCandidate() {
    while (candidateQueue.length) {
      peerConnection.value?.addIceCandidate(
        new RTCIceCandidate(candidateQueue.shift()!),
      )
    }
  }

  function establishDataChannel() {
    for (let index = 0; index < maxConnectionNumber.value; index++) {
      const channel = peerConnection.value?.createDataChannel(
        `fileTransfer${index}`,
        {
          ordered: true,
          protocol: window.crypto.subtle ? 'et/4' : 'et/2',
        },
      )

      if (channel) {
        channel.bufferedAmountLowThreshold = maxBufferedAmount

        channel.onopen = () => {
          if (getSendChannelState() === 'open') {
            window.clearTimeout(timeout)
            isConnecting.value = false
            isConnectSuccess.value = true
          }
        }

        channel.onerror = error => {
          console.error(`[ERR] Data channel error: ${error}`)
          isConnecting.value = false
          isConnectSuccess.value = false
        }

        channel.onclose = disconnect

        sendChannels.value.push(channel)
      }
    }
  }

  function getSendChannelState() {
    const sendChannelState = sendChannels.value.map(channel => {
      return channel.readyState
    })

    if (
      sendChannelState.length &&
      sendChannelState.every(state => state === 'open')
    ) {
      return 'open'
    } else {
      return 'pending'
    }
  }

  watch([iceServers, maxConnectionNumber], () => {
    if (peerConnection.value && !isConnectSuccess.value && !isConnecting.value)
      disconnect()
  })

  return {
    discover,
    nearby,
    problem,
    request,
    accept,
    peerConnection,
    isConnectSuccess,
    registered,
    clientId,
    targetId,
    sendChannels,
    channelLimit,
    maxBufferedAmount,
    isConnecting,
    initializeConnection,
    registerClient,
    connectTarget,
    disconnect,
    getSendChannelState,
  }
})
