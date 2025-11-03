'use client'

import { useState, useRef, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Upload, X, Search, Send, ChevronDown } from 'lucide-react'
import parseLLMJson from '@/utils/jsonParser'

interface UploadedDocument {
  id: string
  name: string
  size: number
  uploadDate: string
  content?: string
}

interface Citation {
  document_name: string
  page_number: number
  excerpt: string
  relevance_score: number
}

interface AgentResponse {
  answer: string
  citations: Citation[]
  source_documents: string[]
  confidence: number
  follow_up_suggestions: string[]
}

interface ChatMessage {
  id: string
  type: 'user' | 'agent'
  content: string
  agentData?: AgentResponse
  timestamp: string
}

interface ExpandedCitation {
  citationIndex: number
  messageId: string
}

export default function KnowledgeSearchApp() {
  const [documents, setDocuments] = useState<UploadedDocument[]>([])
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([])
  const [userQuery, setUserQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [showUploadModal, setShowUploadModal] = useState(false)
  const [dragActive, setDragActive] = useState(false)
  const [searchFilter, setSearchFilter] = useState('')
  const [expandedCitation, setExpandedCitation] = useState<ExpandedCitation | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)
  const chatEndRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const scrollToBottom = () => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(() => {
    scrollToBottom()
  }, [chatHistory])

  const filteredDocuments = documents.filter(doc =>
    doc.name.toLowerCase().includes(searchFilter.toLowerCase())
  )

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(e.type === 'dragenter' || e.type === 'dragover')
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)
    handleFiles(e.dataTransfer.files)
  }

  const handleFiles = async (files: FileList) => {
    for (let i = 0; i < files.length; i++) {
      const file = files[i]
      if (file.type === 'application/pdf' && file.size <= 10 * 1024 * 1024) {
        const reader = new FileReader()
        reader.onload = (e) => {
          const newDoc: UploadedDocument = {
            id: Date.now().toString() + i,
            name: file.name,
            size: file.size,
            uploadDate: new Date().toLocaleDateString(),
            content: e.target?.result as string,
          }
          setDocuments(prev => [...prev, newDoc])
        }
        reader.readAsText(file, 'utf-8')
      }
    }
    setShowUploadModal(false)
  }

  const handleDeleteDocument = (docId: string) => {
    setDocuments(prev => prev.filter(doc => doc.id !== docId))
    setDeleteConfirm(null)
  }

  const handleSendQuery = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!userQuery.trim() || documents.length === 0) return

    const userMessage: ChatMessage = {
      id: Date.now().toString(),
      type: 'user',
      content: userQuery,
      timestamp: new Date().toLocaleTimeString(),
    }

    setChatHistory(prev => [...prev, userMessage])
    setUserQuery('')
    setLoading(true)

    try {
      const documentContext = documents
        .map(doc => `[${doc.name}]: ${doc.content || 'Content not available'}`)
        .join('\n\n')

      const response = await fetch('/api/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `Knowledge Base Documents:\n${documentContext}\n\nUser Question: ${userQuery}`,
          agent_id: '690898cc40006cfb21b185cb',
        }),
      })

      const data = await response.json()

      let agentData: AgentResponse = {
        answer: 'Unable to process your question.',
        citations: [],
        source_documents: [],
        confidence: 0,
        follow_up_suggestions: [],
      }

      if (data.success && data.response) {
        try {
          if (typeof data.response === 'string') {
            agentData = JSON.parse(data.response)
          } else {
            agentData = data.response
          }
        } catch {
          agentData = {
            answer: typeof data.response === 'string' ? data.response : JSON.stringify(data.response),
            citations: [],
            source_documents: [],
            confidence: 0.5,
            follow_up_suggestions: [],
          }
        }
      }

      const agentMessage: ChatMessage = {
        id: Date.now().toString(),
        type: 'agent',
        content: agentData.answer,
        agentData,
        timestamp: new Date().toLocaleTimeString(),
      }

      setChatHistory(prev => [...prev, agentMessage])
    } catch (error) {
      console.error('Error querying agent:', error)
      const errorMessage: ChatMessage = {
        id: Date.now().toString(),
        type: 'agent',
        content: 'An error occurred while processing your question. Please try again.',
        timestamp: new Date().toLocaleTimeString(),
      }
      setChatHistory(prev => [...prev, errorMessage])
    } finally {
      setLoading(false)
    }
  }

  const getRelevanceColor = (score: number) => {
    if (score >= 0.8) return 'bg-blue-100 text-blue-900'
    if (score >= 0.6) return 'bg-teal-100 text-teal-900'
    return 'bg-gray-100 text-gray-900'
  }

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes'
    const k = 1024
    const sizes = ['Bytes', 'KB', 'MB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i]
  }

  return (
    <div className="flex h-screen bg-white">
      {/* Left Sidebar - Document Library */}
      <div className="w-80 border-r border-gray-200 flex flex-col bg-white">
        <div className="p-6 border-b border-gray-200">
          <h1 className="text-2xl font-bold text-gray-900 mb-4">Documents</h1>
          <Button
            onClick={() => setShowUploadModal(true)}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white"
          >
            <Upload className="w-4 h-4 mr-2" />
            Upload PDF
          </Button>
        </div>

        <div className="px-6 py-4">
          <div className="relative">
            <Search className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
            <Input
              type="text"
              placeholder="Search documents..."
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              className="pl-10 text-sm border-gray-300"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 pb-6 space-y-3">
          {filteredDocuments.length === 0 ? (
            <div className="text-center py-8">
              <p className="text-sm text-gray-500">No documents uploaded yet</p>
            </div>
          ) : (
            filteredDocuments.map(doc => (
              <Card key={doc.id} className="border-gray-200 hover:border-blue-400 hover:shadow-md transition">
                <CardContent className="p-4">
                  <div className="flex justify-between items-start gap-2">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 truncate">{doc.name}</p>
                      <p className="text-xs text-gray-500 mt-1">{doc.uploadDate}</p>
                      <p className="text-xs text-gray-500">{formatFileSize(doc.size)}</p>
                    </div>
                    <button
                      onClick={() => setDeleteConfirm(doc.id)}
                      className="text-gray-400 hover:text-red-600 transition"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      </div>

      {/* Right Pane - Chat Interface */}
      <div className="flex-1 flex flex-col bg-white">
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {chatHistory.length === 0 ? (
            <div className="flex items-center justify-center h-full">
              <div className="text-center">
                <h2 className="text-2xl font-bold text-gray-900 mb-2">Welcome to Knowledge Search</h2>
                <p className="text-gray-600">Upload documents and ask questions about their content</p>
              </div>
            </div>
          ) : (
            chatHistory.map(msg => (
              <div key={msg.id} className={`flex ${msg.type === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-md px-4 py-3 rounded-lg ${
                    msg.type === 'user'
                      ? 'bg-blue-600 text-white rounded-br-none'
                      : 'bg-gray-100 text-gray-900 rounded-bl-none'
                  }`}
                >
                  <p className="text-sm">{msg.content}</p>

                  {msg.type === 'agent' && msg.agentData && (
                    <div className="mt-4 space-y-3">
                      {msg.agentData.citations && msg.agentData.citations.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-xs font-semibold text-gray-600">Citations:</p>
                          <div className="flex flex-wrap gap-2">
                            {msg.agentData.citations.map((citation, idx) => (
                              <button
                                key={idx}
                                onClick={() =>
                                  setExpandedCitation({
                                    citationIndex: idx,
                                    messageId: msg.id,
                                  })
                                }
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium ${getRelevanceColor(
                                  citation.relevance_score
                                )}`}
                              >
                                <span>{citation.document_name}</span>
                                <span className="text-gray-500">p.{citation.page_number}</span>
                                <ChevronDown className="w-3 h-3" />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {msg.agentData.confidence > 0 && (
                        <div className="text-xs text-gray-600">
                          <span className="font-semibold">Confidence:</span>{' '}
                          {(msg.agentData.confidence * 100).toFixed(0)}%
                        </div>
                      )}

                      {msg.agentData.follow_up_suggestions &&
                        msg.agentData.follow_up_suggestions.length > 0 && (
                          <div className="text-xs text-gray-600">
                            <p className="font-semibold mb-1">Follow-up suggestions:</p>
                            <ul className="list-disc list-inside space-y-1">
                              {msg.agentData.follow_up_suggestions.slice(0, 2).map((suggestion, idx) => (
                                <li key={idx} className="text-gray-500">
                                  {suggestion}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
          <div ref={chatEndRef} />
        </div>

        {expandedCitation && (
          <div className="px-6 py-4 bg-gray-50 border-t border-gray-200">
            {chatHistory.map(msg => {
              if (msg.id === expandedCitation.messageId && msg.agentData) {
                const citation = msg.agentData.citations[expandedCitation.citationIndex]
                if (!citation) return null
                return (
                  <div key="expanded" className="bg-white rounded-lg p-4 border border-teal-200">
                    <div className="flex justify-between items-start mb-2">
                      <div>
                        <p className="text-sm font-semibold text-gray-900">{citation.document_name}</p>
                        <p className="text-xs text-gray-500">
                          Page {citation.page_number} • Relevance: {(citation.relevance_score * 100).toFixed(0)}%
                        </p>
                      </div>
                      <button
                        onClick={() => setExpandedCitation(null)}
                        className="text-gray-400 hover:text-gray-600"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-sm text-gray-700 leading-relaxed italic">"{citation.excerpt}"</p>
                  </div>
                )
              }
              return null
            })}
          </div>
        )}

        {/* Chat Input */}
        <div className="border-t border-gray-200 p-6 bg-white">
          {documents.length === 0 ? (
            <div className="text-center text-gray-500 text-sm">
              Upload documents first to start asking questions
            </div>
          ) : (
            <form onSubmit={handleSendQuery} className="flex gap-3">
              <Textarea
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
                placeholder="Ask a question about your documents..."
                className="flex-1 min-h-12 resize-none border-gray-300 text-sm"
                disabled={loading}
              />
              <Button
                type="submit"
                disabled={loading || !userQuery.trim() || documents.length === 0}
                className="bg-teal-600 hover:bg-teal-700 text-white self-end"
              >
                <Send className="w-4 h-4" />
              </Button>
            </form>
          )}
        </div>
      </div>

      {/* Upload Modal */}
      <Dialog open={showUploadModal} onOpenChange={setShowUploadModal}>
        <DialogContent className="max-w-md">
          <DialogTitle>Upload PDF Documents</DialogTitle>
          <DialogDescription>Drag and drop your PDF files here or click to browse (max 10 MB each)</DialogDescription>

          <div
            onDragEnter={handleDrag}
            onDragLeave={handleDrag}
            onDragOver={handleDrag}
            onDrop={handleDrop}
            className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition ${
              dragActive ? 'border-blue-600 bg-blue-50' : 'border-gray-300 hover:border-gray-400'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf"
              onChange={(e) => e.target.files && handleFiles(e.target.files)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex flex-col items-center justify-center w-full"
            >
              <Upload className="w-8 h-8 text-gray-400 mb-2" />
              <p className="text-sm font-medium text-gray-900">Click or drag files</p>
              <p className="text-xs text-gray-500 mt-1">PDF files up to 10 MB</p>
            </button>
          </div>

          <Button
            onClick={() => setShowUploadModal(false)}
            variant="outline"
            className="w-full mt-4"
          >
            Close
          </Button>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={deleteConfirm !== null} onOpenChange={() => setDeleteConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogTitle>Delete Document</AlertDialogTitle>
          <AlertDialogDescription>
            Are you sure you want to delete this document? This action cannot be undone.
          </AlertDialogDescription>
          <div className="flex gap-3 justify-end mt-4">
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteConfirm && handleDeleteDocument(deleteConfirm)}
              className="bg-red-600 hover:bg-red-700"
            >
              Delete
            </AlertDialogAction>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
